import express from 'express';
import multer from 'multer';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {templates} from '../shared/templates.js';
import {styles} from '../public/styles.js';
import {analyze, encodeMp3} from './music.js';
import {decodeQqAudio, linkedQqAudio, qqAudioFormat} from './qq-audio.js';
import {decodeNcmAudio, isNcmAudio} from './netease-audio.js';
import {rhythm,plan} from './scenes.js';
import {render} from './render.js';
import {model} from './agent.js';
import {search, sourceFor, downloadSource} from './catalog.js';
import {expiringFileName, mediaExpiry} from './online-media.js';
import {transcriptionFor} from './lyric-transcription.js';
import {importLyrics, librarySize, simplifyLyric, trackInfo} from './lyric-library.js';
import {initSkillProject, buildSkillProject, buildLyricPreview, designLyricPrompt, optimizeProjectStoryboard, reviseSkillScene, renderSkill, skillExportKey, skillPreview, skillSketch} from './music-mv.js';

const app=express(), root=path.resolve('.mv-jobs'), media=path.join(root,'media');
fs.mkdirSync(media,{recursive:true});
const upload=multer({dest:media,limits:{fileSize:80*1024*1024,files:1}});
const lyricUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:40*1024*1024,files:1}});
const port=Number(process.env.PORT||4317), origin='http://127.0.0.1:'+port;
const featuredId='project-b39c61fc-3b1a-420e-9be3-4c1b4c5a1c6d';
const stylesAvailable=styles.filter(s=>fs.existsSync('public'+s.cover));
async function pruneOnlineMedia() {
  const now=Date.now();
  const entries=await fs.promises.readdir(media,{withFileTypes:true});
  await Promise.all(entries.filter(entry=>{
    const expiresAt=mediaExpiry(entry.name);
    return entry.isFile() && expiresAt && expiresAt<=now;
  }).map(entry=>fs.promises.rm(path.join(media,entry.name),{force:true})));
}
const sweep=()=>pruneOnlineMedia().catch(error=>console.error('Online media cleanup:',error.code||error.message));
sweep();
setInterval(sweep,5*60*1000).unref();
app.use(express.json({limit:'320kb'}));
app.use('/media',(req,res,next)=>{
  let filename;
  try{filename=decodeURIComponent(req.path)}
  catch{return res.sendStatus(400)}
  const expiresAt=mediaExpiry(filename);
  if(expiresAt){
    res.set('Cache-Control','private, no-store');
    if(expiresAt<=Date.now())return res.status(410).json({error:'在线音源已到期，请重新搜索使用'});
  }
  next();
},express.static(media));
app.get('/api/styles',(req,res)=>res.json(stylesAvailable));
app.get('/api/studio',(req,res)=>res.json({model, engine:'Win-Hao/music-mv', configured: Boolean(process.env.XIU_API_KEY),
  featuredProject:fs.existsSync(path.join(root,featuredId+'.json'))?featuredId:null}));
const fail=(message,status=400)=>Object.assign(Error(message),{status});
function save(id,obj){
  const file=path.join(root,id+'.json');
  fs.writeFileSync(file+'.tmp',JSON.stringify(obj));fs.renameSync(file+'.tmp',file);
}
function load(id,prefix){
  if(typeof id!=='string'||!id.startsWith(prefix+'-')||!/^\w+-[\da-f-]{36}$/.test(id)||!fs.existsSync(path.join(root,id+'.json')))throw fail('项目或素材不存在',404);
  const item=JSON.parse(fs.readFileSync(path.join(root,id+'.json')));
  const expiresAt=prefix==='audio'?mediaExpiry(item.url):mediaExpiry(item.audio);
  if(expiresAt&&expiresAt<=Date.now())throw fail('在线音源已到期，请重新搜索使用',410);
  if(prefix==='audio'&&!item.trackTitle)item.trackTitle=trackInfo(item).title;
  if(prefix==='project'&&item.engine==='music-mv'){
    if(item.lyricsText)item.lyricsText=simplifyLyric(item.lyricsText);
    if(item.lyrics)item.lyrics=item.lyrics.map(([start,end,text,...timing])=>[start,end,simplifyLyric(text),...timing]);
    if(item.timedLyrics)item.timedLyrics=item.timedLyrics.map(cue=>({...cue,text:simplifyLyric(cue.text)}));
  }
  return item;
}
async function registerAudio(filename,name,source,importMethod,expectedFormat){
  const {duration,levels,tags}=await analyze(filename,expectedFormat),id='audio-'+randomUUID();
  const asset={id,name,duration,levels,tags,url:'/media/'+path.basename(filename),source,importMethod};
  asset.trackTitle=trackInfo(asset).title;
  save(id,asset);
  return {...asset,transcription:await transcriptionFor(asset,{start:true})};
}
app.get('/api/songs',async(req,res)=>{
  const query=typeof req.query.q==='string'?req.query.q.trim():'';
  if(query.length<2||query.length>120)throw fail('请输入 2–120 个字符的歌名或艺人');
  res.json(await search(query,req.query.catalog));
});
app.post('/api/songs/import',async(req,res)=>{
  const source=await sourceFor(req.body.id);
  if(!source)throw fail('该音源已失效，请重新搜索',404);
  const filename=path.join(media,expiringFileName(randomUUID()+path.extname(new URL(source.audio).pathname).slice(0,8),source.item.expiresAt));
  try{
    await downloadSource(source,filename);
    res.json(await registerAudio(filename,source.item.title,source.item));
  }catch(error){
    fs.rmSync(filename,{force:true});
    if(error.status)throw error;
    console.error('Music import failed:',error.message);
    throw fail('无法导入该音源。请选择其他版本，或上传 1 秒至 15 分钟的音频');
  }
});
app.post('/api/uploads',upload.single('audio'),async(req,res)=>{
  if(!req.file)throw fail('请选择音频');
  const original=Buffer.from(req.file.originalname,'latin1').toString('utf8');
  const uploaded=req.file.path;
  let decoded, retained=false;
  try{
    const ncm=await isNcmAudio(uploaded);
    const format=ncm?null:await qqAudioFormat(uploaded,original);
    if(format?.needsKey){
      const id=await linkedQqAudio(root,uploaded);
      if(id){
        const asset=load(id,'audio'), local=path.join(media,path.basename(asset.url));
        if(fs.existsSync(local)){
          res.json({...asset,importMethod:'qq-linked',transcription:await transcriptionFor(asset,{start:true})});
          return;
        }
      }
    }else if(!ncm&&!format){
      const asset=await registerAudio(uploaded,original);
      retained=true;
      res.json(asset);
      return;
    }
    decoded=path.join(media,randomUUID());
    if(ncm) await decodeNcmAudio(uploaded,decoded);
    else await decodeQqAudio(uploaded,decoded,format);
    res.json(await registerAudio(decoded,path.parse(original).name,undefined,ncm?'ncm-decoded':'qq-decoded',format?.audioFormat));
    decoded=undefined;
  }catch(error){
    if(error.status)throw error;
    throw fail('无法读取音频，请使用 1 秒至 15 分钟的有效歌曲文件');
  }finally{
    if(!retained)fs.rmSync(uploaded,{force:true});
    if(decoded)fs.rmSync(decoded,{force:true});
  }
});
app.get('/api/uploads/:id',(req,res)=>res.json(load(req.params.id,'audio')));
const mp3Jobs=new Map();
app.post('/api/uploads/:id/mp3',async(req,res)=>{
  const asset=load(req.params.id,'audio');
  const filename=expiringFileName(asset.id+'-320k.mp3',mediaExpiry(asset.url)), output=path.join(media,filename);
  if(!fs.existsSync(output)){
    if(!mp3Jobs.has(asset.id)){
      const temporary=output+'.'+randomUUID()+'.tmp';
      const job=encodeMp3(path.join(media,path.basename(asset.url)),temporary)
        .then(()=>fs.renameSync(temporary,output))
        .catch(error=>{console.error('MP3 encode:',error.stderr||error.message);throw fail('MP3 转换失败，请检查原音频能否播放',422)})
        .finally(()=>{mp3Jobs.delete(asset.id);fs.rmSync(temporary,{force:true})});
      mp3Jobs.set(asset.id,job);
    }
    await mp3Jobs.get(asset.id);
  }
  res.json({url:'/media/'+filename,name:(path.parse(path.basename(asset.name)).name||'音频')+'.mp3'});
});
app.get('/api/uploads/:id/transcription',async(req,res)=>res.json(await transcriptionFor(load(req.params.id,'audio'))));
app.post('/api/uploads/:id/transcription',async(req,res)=>{
  const {language}=req.body || {};
  if(language!==undefined&&!['auto','zh'].includes(language))throw fail('请选择自动检测或中文识别');
  res.json(await transcriptionFor(load(req.params.id,'audio'),{start:true,language}));
});
app.get('/api/lyrics/library',(req,res)=>res.json({total:librarySize()}));
app.post('/api/lyrics/library',lyricUpload.single('library'),(req,res)=>{
  if(!req.file)throw fail('请选择歌词库文件');
  const filename=Buffer.from(req.file.originalname,'latin1').toString('utf8');
  const fallback=req.body.assetId?trackInfo(load(req.body.assetId,'audio')):undefined;
  res.json(importLyrics(req.file.buffer,filename,fallback));
});
function projectSrt(input, asset) {
  let srt=typeof input.srt==='string'?input.srt:'';
  if(!srt&&input.reuseSrt){
    const previous=load(input.reuseSrt,'project');
    if(previous.engine!=='music-mv'||previous.assetId!==asset.id)throw fail('请重新选择歌词文件');
    const filename=path.join(root,previous.id,'lyrics.srt');
    if(fs.existsSync(filename))srt=fs.readFileSync(filename,'utf8');
  }
  if(Buffer.byteLength(srt)>180000)throw fail('SRT 文件须小于 180 KB',413);
  return srt;
}
app.post('/api/lyrics/prompt',async(req,res)=>{
  const asset=load(req.body.assetId,'audio');
  const project=initSkillProject(req.body,asset);
  const controller=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)controller.abort()});
  try{
    const draft=await designLyricPrompt(project,asset,projectSrt(req.body,asset),controller.signal);
    if(!controller.signal.aborted)res.json(draft);
  }catch(error){if(!controller.signal.aborted)throw error}
});
const generations=new Map();
const previewSteps=[
  ['prepare','读取歌词与时间轴'],
  ['story','根据歌曲选择故事'],
  ['lyrics','设计歌词画面与光色'],
  ['motion','优化构图与运镜'],
  ['animation','编排动画与转场'],
  ['render','渲染并校验画格'],
  ['review','对照原版检查画风、配色与转场'],
  ['save','保存预览'],
];
const mvSteps=[
  ['prepare','准备音频与分镜'],
  ['audio','分析拍点与歌词'],
  ['story','根据歌曲选择故事'],
  ['lyrics','设计歌词画面与光色'],
  ['motion','优化构图与运镜'],
  ['planning','设计整段镜头'],
  ['animation','编排动画与转场'],
  ['render','渲染并校验画格'],
  ['review','对照原版审查并返修样帧'],
  ['save','保存 MV'],
];
const editSteps=[
  ['prepare','读取当前画面'],
  ['animation','AI 修改画面'],
  ['render','渲染并检查'],
  ['review','检查修改后的动作与构图'],
  ['save','保存修改'],
];
function startGeneration(project, kind, build, renderError, {id=project.id,beforeSave}={}){
  const steps=(kind==='preview'?previewSteps:kind==='edit'?editSteps:mvSteps).map(([id,label])=>({id,label,status:'pending'}));
  const job={kind,status:'working',steps,startedAt:Date.now()};
  generations.set(id,job);
  function stage(id,message){
    const current=steps.find(step=>step.status==='active');
    if(current&&current.id!==id)current.status='done';
    steps.find(step=>step.id===id).status='active';
    job.stage=message;
  }
  function skip(id,label){
    const item=steps.find(step=>step.id===id);
    if(label)item.label=label;
    item.status='reused';
  }
  stage('prepare',kind==='preview'?'正在整理歌词、时间码和导演提示词…':kind==='edit'?'已收到修改，正在读取当前画面…':'正在准备歌曲和已确认的导演提示词…');
  build(stage,skip).then(()=>{
    stage('save',kind==='preview'?'正在保存预览…':kind==='edit'?'正在保存修改…':'正在保存 MV…');
    beforeSave?.();
    const finishedAt=Date.now();
    project.generation.progress={kind,status:'done',startedAt:job.startedAt,finishedAt,
      steps:steps.map(step=>step.id==='save'?{...step,status:'done'}:step)};
    save(project.id,project);
    steps.at(-1).status='done';
    job.status='done';job.project=project;job.finishedAt=finishedAt;
  }).catch(error=>{
    console.error(kind==='preview'?'lyric preview:':'music-mv generation:',error.stderr||error.message);
    const current=steps.find(step=>step.status==='active');
    if(current)current.status='failed';
    job.status='failed';job.error=error.cmd?renderError:error.message;
  }).finally(()=>{
    job.finishedAt??=Date.now();
    setTimeout(()=>generations.delete(id),30*60*1000).unref();
  });
  return {id,...job};
}
app.post('/api/lyric-previews',(req,res)=>{
  if(!process.env.XIU_API_KEY)throw fail('请先配置导演模型',503);
  const input=req.body;
  const asset=input.assetId?load(input.assetId,'audio'):{duration:input.end,name:'歌词画格试稿'};
  if(!input.assetId&&(!Number.isFinite(input.end)||input.end>900||input.offset!==0))throw fail('请提供有效的画格预览时长');
  const p=initSkillProject(input,asset,'project-'+randomUUID());
  const srt=projectSrt(input,asset);
  res.status(202).json(startGeneration(p,'preview',(stage,skip)=>buildLyricPreview(p,asset,srt,stage,skip),
    '画格渲染未通过检查，请重试'));
});
app.post('/api/projects',async(req,res)=>{
  if(req.body.engine==='music-mv'){
    if(!process.env.XIU_API_KEY) throw fail('请在服务端配置 XIU_API_KEY 后使用 AI 导演',503);
    const asset=load(req.body.assetId,'audio');
    const p=initSkillProject(req.body,asset,'project-'+randomUUID());
    const srt=projectSrt(req.body,asset);
    if(req.body.background===true){
      return res.status(202).json(startGeneration(p,'mv',(stage,skip)=>buildSkillProject(p,asset,srt,stage,skip),
        '动画没有通过画面校验，请重试'));
    }
    await buildSkillProject(p,asset,srt);
    save(p.id,p);
    return res.json(p);
  }
  const {assetId,styleId,templateId='art',brief='',mode,offset,end}=req.body;
  const a=load(assetId,'audio'),style=stylesAvailable.find(s=>s.id===styleId);
  if(!templates.some(t=>t.id===templateId)||!style||!['ai','local'].includes(mode)||!Number.isFinite(offset)||!Number.isFinite(end)||offset<0||end>a.duration+.001||end-offset<.95||end-offset>30.01)throw fail('请选择有效画风和 1–30 秒片段');
  const frames=Math.floor((end-offset)*24);
  const p={id:'project-'+randomUUID(),version:1,assetId,styleId,templateId,brief:String(brief).slice(0,1000),mode,offset,frames,cover:style.cover,palette:style.palette,audio:a.url,scenes:rhythm(a.levels,offset,frames)};
  if(templateId!=='art'){
    p.energy=a.levels.slice(Math.floor(offset*10),Math.ceil(end*10));
    const phrases=p.brief.split(/[，。！？、；\n]/u).map(v=>v.trim()).filter(Boolean);
    p.scenes.forEach((s,i)=>{s.title=(phrases[i%phrases.length]||a.name.replace(/\.[^.]+$/,'')).slice(0,12);s.icon=['clock','target','bulb'][i%3]});
  }
  if(mode==='ai')p.scenes=await plan({brief:p.brief,templateId,style:style.name,frames,energy:a.levels.slice(Math.floor(offset*10),Math.ceil(end*10))},p.scenes);
  save(p.id,p);res.json(p);
});
app.get('/api/generations/:id',(req,res)=>{
  const job=generations.get(req.params.id);
  if(!job)throw fail('生成任务已结束',404);
  res.json(job);
});
const motionDraftFile=p=>path.join(root,p.id+'-motion-draft-'+p.version+'.json');
const motionDrafts=new Map();
app.post('/api/projects/:id/motion-draft',async(req,res)=>{
  const p=load(req.params.id,'project');
  if(req.body.version!==p.version)throw fail('项目版本已变化，请刷新后重试',409);
  if(!p.lyricStoryboard?.moments?.length||!p.lyrics?.length)throw fail('请先生成一份歌词分镜',400);
  const file=motionDraftFile(p);
  if(fs.existsSync(file))return res.json(JSON.parse(fs.readFileSync(file,'utf8')));
  if(!motionDrafts.has(file)){
    const job=optimizeProjectStoryboard(p).then(draft=>{
      fs.writeFileSync(file+'.tmp',JSON.stringify(draft));fs.renameSync(file+'.tmp',file);
      return draft;
    }).finally(()=>motionDrafts.delete(file));
    motionDrafts.set(file,job);
  }
  res.json(await motionDrafts.get(file));
});
app.get('/api/projects/:id',(req,res)=>{
  const p=load(req.params.id,'project'),file=motionDraftFile(p);
  if(p.id===featuredId)p.trackTitle='渡口灯市';
  else if(!p.trackTitle&&p.assetId){
    try{p.trackTitle=load(p.assetId,'audio').trackTitle}
    catch(error){if(error.status!==404)throw error}
  }
  if(fs.existsSync(file))p.motionDraft=JSON.parse(fs.readFileSync(file,'utf8'));
  res.json(p);
});
app.get('/api/projects/:id/preview',async(req,res)=>{
  const p=load(req.params.id,'project');
  if(!p.native)throw fail('此项目没有原生绘图页面',404);
  res.set('Cache-Control','no-store').type('html').send(await skillPreview(p));
});
app.get('/api/projects/:id/sketches/:shot',(req,res)=>{
  const p=load(req.params.id,'project'),file=skillSketch(p,Number(req.params.shot));
  if(!file||!fs.existsSync(file))throw fail('未找到分镜草图',404);
  res.sendFile(file,{dotfiles:'allow'});
});
app.get('/api/projects/:id/lyric-frames/:moment',(req,res)=>{
  const p=load(req.params.id,'project'),file=skillSketch(p,Number(req.params.moment),true);
  if(!file||!fs.existsSync(file))throw fail('未找到歌词画格',404);
  res.sendFile(file,{dotfiles:'allow'});
});
app.get('/api/projects/:id/credits',(req,res)=>{
  const p=load(req.params.id,'project'),c=p.credits;
  if(!c)throw fail('此项目没有目录音源署名',404);
  res.attachment('music-credits.txt').type('text/plain').send([
    c.title,c.artist,c.url,c.license,c.licenseUrl,
    '音源已裁剪并配入视频 · Audio trimmed and synchronized to video',
    (c.license||'').includes('BY-SA')?'含此音源的改编成片按相同许可共享 · Share the adapted video under the same license.':'',
  ].filter(Boolean).join('\n')+'\n');
});
app.post('/api/projects/:id/edits',async(req,res)=>{
  const p=load(req.params.id,'project'),{version,index,instruction,motion,caption,undo,background,scope,repair}=req.body;
  if(version!==p.version)throw fail('项目版本已变化，请刷新页面',409);
  const before=p.scenes,previousNative=p.native,previousStyleReference=p.generation?.styleReference,previousQuality=p.generation?.quality;
  const previousArtDirection={palette:p.palette,character:p.character,brief:p.brief,
    lyricStoryboard:p.lyricStoryboard??null,paperTransitions:p.paperTransitions??null,lightGrade:p.lightGrade??null,
    storyDirection:p.storyDirection??null};
  const repairMotion=repair==='character-motion';
  if(repairMotion&&(p.engine!=='music-mv'||!p.native))throw fail('此项目需要可编辑的原生动画');
  const all=repairMotion||scope==='all';
  const revision=repairMotion?'修复人物动作僵硬、整身倾斜、头发或头颈与身体脱离。':
    typeof instruction==='string'?instruction.trim().slice(0,1000):'';
  function keepPrevious(){
    p.previous=before;
    if(previousNative){
      p.previousNative=previousNative;
      p.previousArtDirection=previousArtDirection;
    }
    p.previousStyleReference=previousStyleReference;
    p.previousQuality=previousQuality;
  }
  function nextVersion(){
    if(load(p.id,'project').version!==version)throw fail('项目版本已变化，请刷新页面',409);
    p.version++;
  }
  if(revision&&p.engine==='music-mv'&&(background===true||repairMotion)){
    if(!process.env.XIU_API_KEY)throw fail('请先配置导演模型',503);
    if(!all&&(!Number.isInteger(index)||!p.scenes[index]))throw fail('请选择镜头');
    const id='edit-'+p.id+'-'+version;
    const running=generations.get(id);
    if(running?.status==='working')return res.status(202).json({id,...running});
    const asset=p.assetId?load(p.assetId,'audio'):null;
    keepPrevious();
    return res.status(202).json(startGeneration(p,'edit',stage=>reviseSkillScene(p,asset,revision,index,stage,all,repairMotion),
      '修改后的画面未通过渲染检查，请重试',{id,beforeSave:nextVersion}));
  }
  if(undo && p.previous){
    p.scenes=p.previous;delete p.previous;
    if(p.previousNative){p.native=p.previousNative;delete p.previousNative}
    if(p.previousArtDirection){Object.assign(p,p.previousArtDirection);delete p.previousArtDirection}
    if(p.generation){
      if(p.previousStyleReference)p.generation.styleReference=p.previousStyleReference;
      else delete p.generation.styleReference;
      if(p.previousQuality)p.generation.quality=p.previousQuality;
      else delete p.generation.quality;
    }
    delete p.previousStyleReference;
    delete p.previousQuality;
    if(p.generation?.progress?.kind==='edit')delete p.generation.progress;
  }
  else{
    if(!Number.isInteger(index)||!p.scenes[index])throw fail('请选择镜头');
    if(revision&&p.engine==='music-mv'){
      p.scenes=[...p.scenes];
      await reviseSkillScene(p,p.assetId?load(p.assetId,'audio'):null,revision,index,undefined,all);
    }
    else if(instruction)p.scenes=await plan({instructionFromUser:String(instruction).slice(0,1000),brief:p.brief,frames:p.frames,templateId:p.templateId,style:p.styleId},p.scenes,index);
    else if(['push','pull','left','right','still'].includes(motion))p.scenes=p.scenes.map((s,i)=>i===index?{...s,motion,cameraEdited:true,caption:String(caption||'').slice(0,80)}:s);
    else throw fail('请选择运镜');
    keepPrevious();
  }
  nextVersion();save(p.id,p);res.json(p);
});
const jobs=new Map();
const exportKey=p=>p.engine==='music-mv'?skillExportKey(p):expiringFileName(p.id+'-'+p.version,mediaExpiry(p.audio));
app.get('/api/projects/:id/export',(req,res)=>{
  const p=load(req.params.id,'project'),key=exportKey(p);
  const filename=key+'.mp4', review=key+'-review.jpg';
  if(fs.existsSync(path.join(media,filename)))return res.json({status:'done',url:'/media/'+filename,...(fs.existsSync(path.join(media,review))?{review:'/media/'+review}:{})});
  res.json({status:'idle'});
});
app.post('/api/projects/:id/exports',(req,res)=>{
  const p=load(req.params.id,'project');
  if(p.previewOnly&&!p.audio)throw fail('请添加可播放音频后，再导出视频预览',400);
  const key=exportKey(p),filename=key+'.mp4',dest=path.join(media,filename);
  const review=key+'-review.jpg';
  if(fs.existsSync(dest))return res.json({status:'done',url:'/media/'+filename,...(fs.existsSync(path.join(media,review))?{review:'/media/'+review}:{})});
  if(!jobs.has(key)||jobs.get(key).status==='failed'){
    const job={status:'rendering',progress:0};jobs.set(key,job);
    const temp=dest+'.part.mp4', onProgress=progress=>job.progress=progress;
    const run=p.engine==='music-mv'?renderSkill(p,load(p.assetId,'audio'),temp,onProgress):render(p,origin,temp,onProgress);
    run.then(result=>{
      fs.renameSync(temp,dest);job.status='done';job.url='/media/'+filename;
      if(result?.review)job.review=result.review;
    }).catch(e=>{fs.rmSync(temp,{force:true});console.error('Render failed:',e.stderr||e.message);job.status='failed';job.error='导出失败，请重试'}).finally(()=>setTimeout(()=>{if(jobs.get(key)===job)jobs.delete(key)},60000).unref());
  }
  res.json({...jobs.get(key),key});
});
app.get('/api/exports/:key',(req,res)=>{const j=jobs.get(req.params.key);if(!j)throw fail('导出任务已结束，请重新获取',404);res.json(j)});
app.use(express.static('dist'));
app.use((err,req,res,next)=>res.status(err.code==='LIMIT_FILE_SIZE'?413:err.status||502).json({error:err.code==='LIMIT_FILE_SIZE'?
  (req.path==='/api/lyrics/library'?'歌词库文件须小于 40 MB':'音频文件须小于 80 MB'):String(err.message||'服务暂不可用').slice(0,260)}));
app.listen(port,'127.0.0.1',()=>console.log('Framebeat Studio '+origin));
