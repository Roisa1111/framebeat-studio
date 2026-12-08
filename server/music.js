import ffmpeg from '@ffmpeg-installer/ffmpeg';
import ffprobe from '@ffprobe-installer/ffprobe';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);

export async function encodeMp3(input, output) {
  await run(ffmpeg.path, ['-v', 'error', '-i', input, '-map', '0:a:0', '-vn', '-sn', '-dn',
    '-ac', '2', '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '320k', '-f', 'mp3', output], {timeout: 180000});
}

export async function analyze(file, expectedFormat) {
  const {stdout}=await run(ffprobe.path,['-v','error','-show_format','-show_streams','-of','json',file]);
  const metadata=JSON.parse(stdout);
  if(expectedFormat && (!metadata.format.format_name.split(',').includes(expectedFormat) || metadata.format.probe_score < 25)){
    throw Object.assign(Error('解码结果与文件格式不符，请上传可直接播放的同版本音频。'), {status:415});
  }
  const duration=Number(metadata.format.duration);
  if(!metadata.streams.some(s=>s.codec_type==='audio') || !(duration>=1 && duration<=900)) throw Error('请上传 1 秒至 15 分钟的音频');
  const pcm=(await run(ffmpeg.path,['-v','error','-i',file,'-vn','-ac','1','-ar','4000','-f','s16le','pipe:1'],{encoding:'buffer',maxBuffer:10_000_000})).stdout;
  const levels=[];
  for(let start=0;start<pcm.length;start+=800){
    let sum=0,count=0;
    for(let i=start;i+1<Math.min(start+800,pcm.length);i+=2){sum+=(pcm.readInt16LE(i)/32768)**2;count++}
    levels.push(Math.sqrt(sum/(count||1)));
  }
  const tags = {...metadata.streams.find(stream=>stream.codec_type==='audio')?.tags, ...metadata.format.tags};
  const title = tags.title || tags.TITLE, artist = tags.artist || tags.ARTIST;
  return {duration,levels,tags:{title,artist}};
}
