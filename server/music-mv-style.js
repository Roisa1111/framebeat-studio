import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import {directions} from '../shared/directions.js';
import {pixelArtDirection} from './pixel-stage.js';

const run = promisify(execFile);
const skill = path.resolve('vendor/music-mv');
const styles = fs.readFile(path.join(skill, 'references/styles.md'), 'utf8');
const loaded = new Map();

async function loadReference(id) {
  const style = directions.find(item => item.id === id);
  if (!style) throw Error('music-mv 不支持所选画风');
  const example = 'examples/' + id + '/scene.html';
  const size = style.nativeRatio === '4:3' ? '240:180' : '320:180';
  const [guide, {stdout}] = await Promise.all([
    styles.then(source => source.split(/(?=^## \d+\. )/m).find(section => section.includes('示范：`' + example + '`'))),
    run(ffmpeg.path, ['-v', 'error', '-i', path.join('public/style-reels', id + '.mp4'),
      '-vf', 'fps=6/5,scale=' + size + ':flags=lanczos,tile=3x2', '-frames:v', '1',
      '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2pipe', 'pipe:1'],
    {encoding: 'buffer', timeout: 15000, maxBuffer: 2 * 1024 * 1024}),
  ]);
  if (!guide?.includes(example) || stdout.length < 4) throw Error('无法读取 music-mv 原版画风参考');
  return {example, guide: id === 'pixel' ? guide + pixelArtDirection : guide, image: 'data:image/jpeg;base64,' + stdout.toString('base64')};
}

export function musicMvStyle(id) {
  if (!loaded.has(id)) {
    loaded.set(id, loadReference(id).catch(error => {
      loaded.delete(id);
      throw error;
    }));
  }
  return loaded.get(id);
}
