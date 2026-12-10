import React, {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  ArrowDownToLine, AudioLines, Check, ChevronDown, Clapperboard, ExternalLink, Film, Headphones, Layers3,
  LoaderCircle, Maximize, Music2, Pause, Play, Plus, RotateCcw, Search, SkipBack, SlidersHorizontal, Sparkles, UploadCloud, X,
} from 'lucide-react';
import '../video/music-mv/illustrations.js';
import '../video/music-mv/style-renderers.js';
import '../video/music-mv/scene.js';
import {defaultDirection, directionName, directions, settings} from '../shared/directions';
import {ClockField, RangePicker, readSrtCues, simplifyText} from './lyric-range';
import {ReviewDemo, SampleShowcase} from './review-demo';
import './styles.css';

async function api(url, body, signal) {
  const form = body instanceof FormData;
  const response = await fetch(url, body === undefined ? {cache: 'no-store', signal} : {
    method: 'POST', headers: form ? {} : {'Content-Type': 'application/json'}, body: form ? body : JSON.stringify(body),
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '请求失败，请重试');
  return data;
}
async function followGeneration(initial, update) {
  let job = initial;
  update(job);
  while (job.status === 'working') {
    await new Promise(resolve => setTimeout(resolve, 1000));
    job = await api('/api/generations/' + initial.id);
    update(job);
  }
  if (job.status !== 'done') throw Error(job.error || '制作未完成，请重试');
  return job.project;
}
const time = value => {
  const seconds = Math.max(0, Math.floor(value || 0));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
};
const clock = value => time(value) + ':' + String(Math.floor((Math.max(0, value) % 1) * 24)).padStart(2, '0');
const cueTime = value => {
  const hundredths = Math.round(value * 100);
  return time(hundredths / 100) + '.' + String(hundredths % 100).padStart(2, '0');
};

function GenerationProgress({job}) {
  const [now, setNow] = useState(Date.now);
  const working = job?.status === 'working';
  useEffect(() => {
    if (!working) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [working, job?.startedAt]);
  if (!job || job.status === 'done') return null;
  const next = job.steps?.find(step => step.status === 'pending');
  const label = job.kind === 'preview' ? '画格预览' : job.kind === 'edit' ? '画面修改' : 'MV';
  const description = job.status === 'failed' ? '制作中断 · ' + job.error : job.stage;
  return <section id="generation-progress" className="panel generation-progress" aria-labelledby="generation-title">
    <div className="generation-head">
      <div className="panel-label"><Layers3 size={16}/><h2 id="generation-title">{label}{job.kind === 'edit' ? '进度' : '生成进度'}</h2></div>
      <span className="mono">耗时 {time(((job.finishedAt ?? now) - job.startedAt) / 1000)}</span>
    </div>
    <p role="status" className="generation-message">{description}</p>
    {job.steps && <ol>
      {job.steps.map(step => <li key={step.id} data-state={step.status} aria-current={step.status === 'active' ? 'step' : undefined}>
        <span aria-hidden="true" className="generation-indicator">
          {step.status === 'active' ? <LoaderCircle className="spinner" size={13}/> : ['done', 'reused'].includes(step.status) ? <Check size={13}/> : <i/>}
        </span>
        <span>{step.label}<small>{step.status === 'done' ? '完成' : step.status === 'reused' ? '沿用分镜' :
          step.status === 'failed' ? '失败' : step.status === 'active' ? '进行中' : working && step === next ? '下一步' : '待处理'}</small></span>
      </li>)}
    </ol>}
  </section>;
}

function CompletedGeneration({job}) {
  if (job?.status !== 'done') return null;
  const label = job.kind === 'preview' ? '画格预览已就绪' : job.kind === 'edit' ? '修改已保存' : 'MV 已就绪';
  return <details className="panel completed-generation">
    <summary><span><Check size={15}/>{label}</span><span>制作步骤 <ChevronDown size={13}/></span></summary>
    {!!job.steps?.length && <ol>{job.steps.map(step => <li key={step.id}>{step.label}</li>)}</ol>}
  </details>;
}

const fileTitle = value => value.replace(/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm)$/i, '');
const uploadedMp3 = asset => !asset?.source && /\.mp3$/i.test(asset?.name || '') ? {url: asset.url, name: asset.name} : null;
const songTitle = asset => asset?.trackTitle || asset?.tags?.title || asset?.source?.title || (asset?.name ? fileTitle(asset.name) : '');
const projectTitle = (project, asset) => project?.trackTitle || songTitle(asset) || project?.credits?.title || '音乐影像工作台';
const sketchUrl = (project, index) => '/api/projects/' + project.id + '/sketches/' + index + '?v=' + project.version;
const lyricFrameUrl = (project, index) => '/api/projects/' + project.id + '/lyric-frames/' + index + '?v=' + project.version;
const boardKey = (id, style, ratio, offset, end, lyrics) => JSON.stringify([id, style, ratio, offset, end, lyrics]);
const makeDraft = (response, inputs, sourceProject = null) => ({...response, inputs, sourceProject});
const savedSrt = project => project.hasSrt || (project.lyrics?.length && !project.lyricsText && !project.timedLyrics);
function savedBoardKey(project, duration) {
  const srt = savedSrt(project);
  const source = srt || project.lyricsText ? [project.lyricsText || '', undefined, srt ? project.id : undefined] : project.timedLyrics;
  const end = Math.min(duration, project.offset + project.frames / 24);
  return boardKey(project.assetId, project.styleId, project.ratio, project.offset, end, source);
}
const LegacyPlayer = lazy(() => import('./legacy-player'));

function projectUrl(id, version) {
  return id ? '?project=' + encodeURIComponent(id) + '&v=' + version : '?new=1';
}

function Mark() {
  return <span className="mark" aria-hidden="true"><i/><i/><i/><i/><i/></span>;
}

function Brand() {
  return <a className="brand" href="/" aria-label="Framebeat 首页"><Mark/><b>FRAMEBEAT<span> STUDIO</span></b></a>;
}

function ProductionDetails({project}) {
  const generation = project?.generation;
  if (!generation) return null;
  const returned = [...new Set(generation.calls?.map(call => call.responseModel).filter(Boolean))];
  const quality = generation.quality;
  const lifted = project.lightGrade?.filter(Boolean).length || 0;
  return <details className="production-details">
    <summary>制作记录</summary>
    <dl>{project.paperTransitions?.length > 0 && <><dt>纸艺转场</dt><dd>纸页动画</dd></>}
      {generation.lyricSkill && <><dt>歌词 Skill</dt><dd>{generation.lyricSkill}</dd></>}
      {generation.creativeSkills?.length > 0 && <><dt>理解与审美 Skill</dt><dd>{generation.creativeSkills.join('、')}</dd></>}
      {generation.motionSkill && <><dt>镜头 Skill</dt><dd>{generation.motionSkill}</dd></>}
      <dt>请求模型</dt><dd>{project.model}</dd>
      {returned.length > 0 && <><dt>网关返回</dt><dd>{returned.join('、')}</dd></>}
      {lifted > 0 && <><dt>画面亮度</dt><dd>已校正 {lifted} 镜</dd></>}
      {quality && <><dt>{quality.reference ? '原版对照审查' : '样帧审查'}</dt><dd>{quality.status === 'passed' ? (quality.revised ? '已返修并复查' : '已审查') :
        quality.status === 'needs-review' ? '仍有画面问题待确认' : '本次未完成视觉审查'}</dd></>}
    </dl>
  </details>;
}

const storyModes = {solo: '独角', duo: '双人', object: '物件叙事', landscape: '环境叙事'};

function StoryChoices({direction, onPick}) {
  const selected = direction?.candidates.find(story => story.id === direction.selectedId);
  if (!selected) return null;
  const featured = selected.cast?.find(actor => actor.role === 'featured');
  return <div className="story-choices">
    {onPick && direction.candidates.length > 1 ? <label>故事方向
      <select value={selected.id} onChange={event => onPick(event.target.value)}>
        {direction.candidates.map(story => <option key={story.id} value={story.id}>{story.title} · {storyModes[story.mode]}</option>)}
      </select>
    </label> : <strong>{selected.title} · {storyModes[selected.mode]}</strong>}
    <p>{selected.setting} · {selected.premise}</p>
    {featured && <small>{featured.presence === 'memory' ? '回忆中出镜' : '核心人物'} · {featured.name}</small>}
    <small>{selected.evidence[0]?.reason}</small>
  </div>;
}

function LyricBoard({board, project, onMoment}) {
  if (!board?.moments?.length) return null;
  return <details id={project ? 'lyric-frames' : undefined} className={'lyric-board' + (project ? ' lyric-gallery panel' : '')} open>
    <summary>{project ? '歌词画格' : '歌词画面方案'}</summary>
    {project && <StoryChoices direction={project.storyDirection}/>}
    {board.theme && <p className="board-theme">{board.theme}</p>}
    {board.continuity && <p className="board-continuity">{board.continuity}</p>}
    {board.styleTreatment && <p className="board-continuity">{board.styleTreatment}</p>}
    <ol>{board.moments.map((moment, index) => <li key={index}>
      {project?.native && <button className="board-frame" type="button" aria-label={'在监视器查看' + moment.title} onClick={() => onMoment(moment)}>
        <img loading="lazy" alt={moment.title} src={lyricFrameUrl(project, index)}/>
      </button>}
      <div className="board-title"><strong>{moment.title}</strong><span className="mono">{cueTime(moment.from)}–{cueTime(moment.to)}</span></div>
      <p className="board-cue">{moment.firstCue === moment.lastCue ? '第 ' + moment.firstCue + ' 句' : '第 ' + moment.firstCue + '–' + moment.lastCue + ' 句'}
        {[moment.emotion, moment.image].filter(Boolean).map(part => <span key={part}> · {part}</span>)}
      </p>
      {moment.interpretation && <p className="board-interpretation">{moment.interpretation}</p>}
      {moment.visual && <p className="board-camera">
        {({wide: '远景', medium: '中景', detail: '特写'})[moment.visual.scale]} · {moment.visual.focus} · {moment.visual.reveal}
      </p>}
      {(moment.colorDirection || moment.colors?.length > 0) && <div className="board-color">
        {moment.colors?.length > 0 && <span className="board-swatches" aria-hidden="true">
          {moment.colors.map((color, index) => <i key={index} style={{backgroundColor: color}}/>)}
        </span>}
        {moment.colorDirection && <p>{moment.colorDirection}</p>}
      </div>}
      <p>{moment.acting ? [moment.acting.trigger, moment.acting.gesture, moment.acting.settle].join(' ') : moment.action}</p>
      {moment.shot && <p className="board-camera">{moment.shot}</p>}
      {moment.transition && <p className="board-camera">{moment.transition}</p>}
    </li>)}</ol>
  </details>;
}

function MotionReview({draft, project, onMoment}) {
  return <section className="panel motion-review" id="motion-review" aria-label="镜头优化稿">
    <div className="panel-top"><div className="panel-label"><Clapperboard size={16}/><h2>镜头优化稿</h2></div>
      <div className="viewer-top-tools"><span className="mono motion-engine">{draft.motionSkill}</span><span className="status-pill"><i/>待确认</span></div></div>
    {draft.storyboard.theme && <p className="motion-theme">{draft.storyboard.theme}</p>}
    <ol>{draft.storyboard.moments.map((moment, index) => {
      const previous = draft.originalStoryboard.moments[index];
      return <li key={index}>
        <div className="board-title"><strong>{moment.title}</strong><span className="mono">{cueTime(moment.from)}–{cueTime(moment.to)}</span></div>
        {project && <button className="board-frame" type="button" aria-label={'查看原版画格 ' + previous.title} onClick={() => onMoment(previous)}>
          <img loading="lazy" src={lyricFrameUrl(project, index)} alt="原版画格"/>
        </button>}
        <details className="motion-before"><summary>优化前 · {previous.title}</summary><p>{previous.shot} {previous.action}</p></details>
        <dl><dt>构图</dt><dd>{moment.composition}</dd><dt>运镜</dt><dd>{moment.camera}</dd><dt>角色动作</dt><dd>{moment.performance}</dd></dl>
      </li>;
    })}</ol>
  </section>;
}

function Viewer({project, direction, reference, asset, loadingMaterial, lyricsStatus, lyricsPending, stage, exportAction, exportError, onPrepare, onReturn, selected, seekRequest, pauseRequest, onError, onPosition}) {
  const audio = useRef(), canvas = useRef(), frame = useRef(), remotion = useRef(), reel = useRef(), nativeFrame = useRef(), current = useRef(0);
  const [running, setRunning] = useState(false), [pos, setPos] = useState(0), [demo, setDemo] = useState(false);
  const [reelDuration, setReelDuration] = useState(6);
  const [readyPreview, setReadyPreview] = useState(false);
  const official = reference;
  const native = !reference && project?.native ? project.id + '-' + project.version : null;
  const attachNativeFrame = useCallback(node => {
    nativeFrame.current = node;
    setReadyPreview(false);
  }, []);
  const seekNative = useCallback(t => nativeFrame.current?.contentWindow?.postMessage({framebeatSeek: true, time: t}, '*'), []);
  const useLegacy = !reference && project && project.engine !== 'music-mv';
  const empty = Boolean(loadingMaterial) || (!reference && !project);
  const monitorTitle = loadingMaterial?.title || songTitle(asset) || (stage ? 'Agent 正在制作' : '从你的歌曲开始');
  const monitorStatus = loadingMaterial?.status || stage || lyricsStatus;
  const aspect = reference ? Object.values(settings).find(item => item.label === direction.nativeRatio)
    : project?.format || settings.landscape;
  const duration = official ? reelDuration : (project?.frames || 144) / 24;
  const styleName = reference ? direction.name : directionName(project?.styleId) || direction.name;
  const still = native ? sketchUrl(project, selected) : direction.cover;

  const paint = useCallback(t => {
    if (native) seekNative(t);
    else if (canvas.current && project && !official && !useLegacy) {
      const g = canvas.current.getContext('2d');
      globalThis.FramebeatDraw(g, project, aspect.width, aspect.height, t);
    }
    current.current = t;
    setPos(t);
    if (!reference) onPosition(t);
  }, [project, official, aspect, useLegacy, native, seekNative, reference, onPosition]);

  useEffect(() => {
    audio.current?.pause();
    reel.current?.pause();
    setRunning(false);
    setDemo(false);
    setReelDuration(6);
    paint(0);
  }, [direction.id, paint]);

  useEffect(() => {
    if (!native) return;
    const message = event => {
      if (event.source !== nativeFrame.current?.contentWindow) return;
      if (event.data?.framebeatNative === 'ready') {
        seekNative(current.current);
        setReadyPreview(true);
      }
      if (event.data?.framebeatNative === 'error') onError('原生画布预览出现问题，请重新打开项目');
    };
    window.addEventListener('message', message);
    return () => window.removeEventListener('message', message);
  }, [native, seekNative, onError]);

  useEffect(() => {
    if (!seekRequest) return;
    const t = seekRequest.frame / 24;
    if (useLegacy) remotion.current?.seekTo(seekRequest.frame);
    else if (!reference) {
      if (audio.current?.readyState) audio.current.currentTime = (project?.offset || 0) + t;
      paint(t);
    }
  }, [seekRequest]); // Seek events also fire when the same shot is selected twice.

  useEffect(() => {
    if (!pauseRequest) return;
    audio.current?.pause();
    reel.current?.pause();
    remotion.current?.pause();
    setRunning(false);
  }, [pauseRequest]);

  useEffect(() => {
    if (!running || official) return;
    let handle, last = 0;
    function tick(now) {
      const t = (audio.current?.currentTime || 0) - (project?.offset || 0);
      if (t >= duration) {
        paint(duration - 1 / 24);
        audio.current?.pause();
        setRunning(false);
        return;
      }
      if (now - last >= 1000 / 24) {
        paint(Math.max(0, t));
        last = now;
      }
      handle = requestAnimationFrame(tick);
    }
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [running, official, duration, project?.offset, paint]);

  async function toggle() {
    const media = official ? reel.current : audio.current;
    if (running) { media?.pause(); setRunning(false); return; }
    const start = current.current >= duration - 1 / 12 ? 0 : current.current;
    paint(start);
    if (!media) return;
    try {
      if (official) {
        if (media.readyState && Math.abs(media.currentTime - start) > .05) media.currentTime = start;
        setDemo(true);
      } else media.currentTime = (project?.offset || 0) + start;
      await media.play();
      setRunning(true);
    } catch {
      onError(reference ? '样片暂时无法播放' : '当前浏览器无法播放该音轨，仍可拖动预览和导出 MP4');
    }
  }

  function scrub(t) {
    if (official) {
      if (reel.current) reel.current.currentTime = t;
      setDemo(t > 0);
    } else if (audio.current?.readyState) audio.current.currentTime = (project?.offset || 0) + t;
    paint(t);
  }

  return <section className="panel viewer" id="monitor" aria-label="预览监视器">
    <div className={'panel-top' + (exportAction && !reference ? ' has-export' : '')}>
      <div className="panel-label"><Clapperboard size={16}/><h2>预览监视器</h2></div>
      <div className="viewer-top-tools">
        {reference && !empty && <button className="small-action" onClick={onReturn}>{project ? '返回项目' : '关闭样片'}</button>}
        {!empty && <><span className="status-pill"><i/>{reference ? '画风参考' : project.previewOnly ? (project.audio ? 'Agent 原声预览' : 'Agent 画格预览') : project.generation?.source === 'agent' ? 'Agent 生成动画' : '项目动画'}</span>
          <span className="mono format-chip">{aspect.label}</span></>}
        {!reference && !loadingMaterial && exportAction}
      </div>
    </div>
    {!reference && exportError && <p className="export-error" role="alert">{exportError}</p>}
    {empty ? <div className="empty-monitor">
      <div>
        {loadingMaterial || stage || lyricsPending ? <LoaderCircle className="spinner" size={27}/> : <Clapperboard size={27}/>}
        <h3>{monitorTitle}</h3>
        {monitorStatus && <p className="monitor-status" role="status">{monitorStatus}</p>}
        {!loadingMaterial && !stage && <>
          {!asset && <p>搜索或上传音频，再用提示词描述你的画面。</p>}
          <button className="small-action" onClick={onPrepare}>{asset ? '打开导演设定' : '添加歌曲'}</button>
        </>}
      </div>
    </div> : <>
    <div className={'viewer-shell' + (!useLegacy && aspect.label === '9:16' ? ' portrait'
      : reference && aspect.label === '4:3' ? ' classic' : reference && !useLegacy ? ' preview-landscape' : '')} ref={frame}>
      {useLegacy
        ? <Suspense fallback={<div className="loading-player" role="status">正在载入模板预览…</div>}>
            <LegacyPlayer player={remotion} key={project.id} project={project} reference={false}/>
          </Suspense>
        : <>
          <div className="picture" style={{'--film-ratio': aspect.width + ' / ' + aspect.height, '--monitor-art': 'url("' + still + '")'}}>
            <div className="screen-media">
            {official
              ? <><video key={direction.id} ref={reel} src={direction.reel} poster={direction.cover} muted playsInline preload="none"
                  aria-label={direction.name + ' 画风参考'}
                  className={demo ? 'reel playing-reel' : 'reel'}
                  onLoadedMetadata={e => setReelDuration(e.currentTarget.duration)}
                  onTimeUpdate={e => paint(e.currentTarget.currentTime)}
                  onEnded={() => setRunning(false)}/>
                {!demo && <div className="cover"><img src={direction.cover} alt=""/></div>}</>
              : native
                ? <><div className="cover"><img src={still} alt=""/></div>
                    <iframe key={native} ref={attachNativeFrame} sandbox="allow-scripts"
                      className={'native-monitor' + (readyPreview ? ' ready' : '')}
                      title="动画画布" src={'/api/projects/' + project.id + '/preview?v=' + project.version}/></>
                : <canvas ref={canvas} width={aspect.width} height={aspect.height} aria-label="代码动画画面"/>}
            </div>
            {(official || project?.audio) && <button className={'big-play' + (running ? ' is-playing' : '')} onClick={toggle} aria-label={running ? '暂停预览' : official ? '播放样片' : '播放动画'}>
              {running ? <Pause size={21} fill="currentColor"/> : <Play size={21} fill="currentColor"/>}
            </button>}
          </div>
          {!reference && project?.audio && <audio ref={audio} src={project.audio} preload="auto" onEnded={() => setRunning(false)}/>}
          <div className="transport">
            {(official || project?.audio) && <button className="icon-button" onClick={toggle} aria-label={running ? '暂停' : '播放'}>{running ? <Pause size={15}/> : <Play size={15} fill="currentColor"/>}</button>}
            <button className="icon-button rewind" aria-label="回到开头" onClick={() => scrub(0)}><SkipBack size={15}/></button>
            <span className="mono timecode">{clock(pos)}<span className="time-divider" aria-hidden="true"> / </span><span className="total-time">{clock(duration)}</span></span>
            <input type="range" className="scrub" aria-label="预览时间" min="0" max={Math.max(0, duration - 1 / 24)} step={1 / 24}
              value={Math.min(pos, duration - 1 / 24)} onChange={e => scrub(Number(e.target.value))}
              style={{'--position': (pos / duration * 100) + '%'}}/>
            {!reference && <span className="mono frame-rate">24 FPS</span>}
            <button className="icon-button" aria-label="全屏预览" onClick={() => {
              const operation = document.fullscreenElement ? document.exitFullscreen() : frame.current.requestFullscreen?.();
              operation?.catch(() => onError('当前浏览器无法开启全屏'));
            }}><Maximize size={16}/></button>
          </div>
        </>}
    </div>
    <div className="monitor-caption">
      <div><strong>{reference ? styleName : project?.scenes[selected]?.title}</strong>
        <span>{reference ? direction.detail : project?.scenes[selected]?.note}</span></div>
      {!official && project.generation?.source === 'agent' && <span className="mono animation-model">{project.model}</span>}
    </div>
    </>}
  </section>;
}

function Timeline({asset, project, offset, end, onShot, selected, playhead, reference}) {
  const duration = project ? project.frames / 24 : asset?.duration || 0;
  const clipStart = project?.offset || 0;
  const bars = useMemo(() => {
    if (!asset?.levels?.length) return [];
    const points = asset.levels;
    const start = Math.floor(clipStart / asset.duration * points.length);
    const stop = Math.min(points.length, Math.ceil((clipStart + duration) / asset.duration * points.length));
    const section = points.slice(start, stop);
    if (!section.length) return [];
    const count = Math.min(220, section.length * 3);
    const peak = Math.max(...section, .025);
    return Array.from({length: count}, (_, i) => {
      const index = i * (section.length - 1) / Math.max(1, count - 1);
      const lower = Math.floor(index);
      const level = section[lower] + ((section[lower + 1] ?? section[lower]) - section[lower]) * (index - lower);
      return Math.max(6, 97 * (level / peak) ** .8);
    });
  }, [asset, clipStart, duration]);
  const frames = project?.frames || 0;

  return <section className="panel timeline" aria-label="音轨与分镜">
    <div className="panel-top"><div className="panel-label"><AudioLines size={17}/><h2>分镜时间线</h2></div>
      <span className="mono timeline-meta">{project ? project.scenes.length + ' 个镜头' : asset ? '已选 ' + time(end - offset) : '等待音频'}</span>
    </div>
    <div className="timeline-body">
      <div className="track-heading" aria-hidden="true"/>
      <div className="times">{Array.from({length: 5}, (_, i) => <span key={i}>{duration ? time(i * duration / 4) : i === 0 ? '00:00' : '–:––'}</span>)}</div>
      <div className="track-heading" title="画面轨"><Film size={15}/><span>画面</span></div>
      {project ? <div className={'shots' + (project.native ? ' storyboard-shots' : '')}>
        {project.scenes.map((shot, index) => <button key={shot.from} aria-pressed={selected === index}
          style={{'--shot-length': (project.scenes[index + 1]?.from ?? frames) - shot.from}} onClick={() => onShot(index, shot.from)}>
          {project.native && <span className="film-frame"><img loading="lazy" src={sketchUrl(project, index)} alt=""/></span>}
          <span className="shot-caption"><strong>{shot.title}</strong><time className="mono">{time(shot.from / 24)}</time></span>
        </button>)}
      </div> : <div className="empty-track"><Film size={15}/><span>生成后可逐镜预览</span></div>}
      <div className="track-heading" title="音频轨"><Music2 size={15}/><span>音频</span></div>
      <div className={'wave' + (bars.length ? ' has-track' : '')} aria-label={asset ? '音频波形' : '等待导入音轨'}>
        {asset && !project && duration > 0 && <div className="region" style={{left: offset / duration * 100 + '%', width: Math.max(0, end - offset) / duration * 100 + '%'}}/>}
        {bars.map((height, i) => <i key={i} style={{height: height + '%'}}/>)}
        {project && <span ref={playhead} className="wave-playhead" hidden={reference} aria-hidden="true"/>}
      </div>
    </div>
  </section>;
}

function SearchResults({results, searched, onImport}) {
  if (!searched) return null;
  if (!results?.items.length) return <p className="empty-result">没有找到匹配音源。试试「歌名 + 艺人」，或上传本地音频。</p>;
  return <div className="search-results" aria-label="歌曲搜索结果">
    {results.items.map(item => <article className="result" key={item.id}>
      <span className="track-icon"><Music2 size={15}/></span>
      <div className="result-copy"><strong title={item.title}>{item.title}</strong>
        <small>{[item.artist, item.album !== item.title && item.album].filter(Boolean).join(' · ')}</small>
        {item.provider ? <a href={item.url} target="_blank" rel="noreferrer">{item.source} · {item.provider}<ExternalLink size={10}/></a>
          : <a href={item.url} target="_blank" rel="noreferrer">{item.license || item.source}<ExternalLink size={10}/></a>}
      </div>
      {item.importable ? <button type="button" onClick={() => onImport(item)}>{item.provider ? '使用' : '导入'}</button> :
        item.provider ? <a className="result-listen" href={item.url} target="_blank" rel="noreferrer"
          aria-label={'试听' + item.title + '（' + item.provider + '）'}>试听<ExternalLink size={11}/></a> : <span className="result-tag">目录</span>}
    </article>)}
    {results.partial && <p className="quiet">部分目录暂时不可用。</p>}
  </div>;
}

function App() {
  const [config, configure] = useState(null);
  const [styleId, setStyle] = useState(defaultDirection);
  const [asset, setAsset] = useState(null), [source, setSource] = useState('search'), [query, setQuery] = useState(''), [results, setResults] = useState(null), [searched, setSearched] = useState(false);
  const [catalog, setCatalog] = useState('music-library');
  const [mp3File, setMp3File] = useState(null);
  const [loadingMaterial, setLoadingMaterial] = useState(null);
  const [offset, setOffset] = useState(0), [end, setEnd] = useState(0), [srt, setSrt] = useState(null);
  const [rangeMode, setRangeMode] = useState('lyrics');
  const [lyricsText, setLyricsText] = useState(''), [showLyrics, setShowLyrics] = useState(true);
  const [transcription, setTranscription] = useState(null), [timedEdits, setTimedEdits] = useState(null);
  const [library, setLibrary] = useState(null);
  const [manualLyrics, setManualLyrics] = useState(false);
  const [ratio, setRatio] = useState('landscape'), [brief, setBrief] = useState('');
  const [promptEdited, setPromptEdited] = useState(false);
  const [writtenBrief, setWrittenBrief] = useState('');
  const audioRevision = useRef(0);
  const [draftBoard, setDraftBoard] = useState(null);
  const [project, setProject] = useState(null), [sampleId, setSampleId] = useState(null), [selected, setSelected] = useState(0), [seekRequest, setSeek] = useState(null);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [exportJob, setExportJob] = useState(null), [dragging, setDragging] = useState(false);
  const exported = exportJob?.status === 'done' ? exportJob : null;
  const [generation, setGeneration] = useState(null);
  const [instruction, setInstruction] = useState('');
  const [editScope, setEditScope] = useState('shot');
  const [auditioning, setAuditioning] = useState(false), [pauseRequest, requestPause] = useState(0);
  const [inspector, setInspector] = useState('audio');
  const playhead = useRef(), displayedFrame = useRef(0), playingShot = useRef(0), initialLyricRange = useRef(null);
  const audioInput = useRef(), srtInput = useRef(), lyricPaste = useRef(), libraryInput = useRef(), audition = useRef(), auditionStop = useRef(0), work = useRef(false), styleLibrary = useRef(), inspectorPanel = useRef();
  const direction = directions.find(item => item.id === styleId);
  const sample = directions.find(item => item.id === sampleId);
  const projectDirection = directions.find(item => item.id === project?.styleId);
  const shot = project?.scenes[selected];
  const activeModel = config?.model || 'gpt-6.2-astra';
  const displayTitle = projectTitle(project, asset);
  useEffect(() => {
    document.title = displayTitle === '音乐影像工作台' ? 'Framebeat Studio · 音乐影像工作台' : displayTitle + ' · Framebeat Studio';
  }, [displayTitle]);
  const recognizedLyrics = timedEdits ?? transcription?.cues;
  const timedLyrics = manualLyrics ? null : recognizedLyrics;
  const boardInputs = useMemo(() => boardKey(asset?.id, styleId, ratio, offset, end,
    manualLyrics ? [lyricsText, srt?.contents, srt?.previous] : timedLyrics), [asset?.id, styleId, ratio, offset, end, manualLyrics, lyricsText, srt, timedLyrics]);
  const activeDraft = draftBoard?.inputs === boardInputs ? draftBoard : null;
  const activeBoard = activeDraft?.storyboard;
  const matchingProject = project && boardInputs === savedBoardKey(project, asset?.duration ?? end);
  const storyDirection = activeDraft?.storyDirection ?? (matchingProject && !promptEdited ? project.storyDirection : null);
  const currentBrief = promptEdited || activeDraft || matchingProject ? brief : writtenBrief;
  const activeMotionDraft = activeDraft?.motionSkill && activeDraft.originalStoryboard ? activeDraft : null;
  const canOptimizeExisting = project?.lyricStoryboard && asset && boardInputs === savedBoardKey(project, asset.duration);
  const staleMotionDraft = Boolean(draftBoard?.motionSkill && !activeMotionDraft);
  const transcribing = ['queued', 'transcribing'].includes(transcription?.status);
  const lyricsFound = transcription?.cues?.length || 0;
  const referenceLyrics = transcription?.online && !transcription.online.aligned;
  const transcriptionLabel = !transcription && asset ? '正在查找参考歌词…' :
    transcription?.status === 'queued' ? (referenceLyrics ? '已找到参考歌词，等待校准…' : '等待识别歌词…')
    : transcription?.status === 'transcribing' ? '正在核对演唱时间…'
    : transcription?.status === 'done' ? (referenceLyrics ? '已匹配 ' + lyricsFound + ' 句参考歌词 · 请试听核对时间'
      : lyricsFound ? '已识别 ' + lyricsFound + ' 句歌词' : '未识别到清晰歌词')
      : transcription?.error;
  const libraryMatch = transcription?.library;
  const reportPosition = useCallback(position => {
    if (!project?.frames) return;
    const frame = Math.max(0, Math.min(project.frames - 1, Math.floor(position * 24 + .00001)));
    displayedFrame.current = frame;
    if (playhead.current) playhead.current.style.left = 100 * frame / project.frames + '%';
    const index = project.scenes.findLastIndex(scene => scene.from <= frame);
    if (index >= 0 && index !== playingShot.current) {
      playingShot.current = index;
      setSelected(index);
    }
  }, [project?.frames, project?.scenes]);

  useEffect(() => {
    const studio = api('/api/studio');
    studio.then(configure).catch(e => setError(e.message));
    api('/api/lyrics/library').then(setLibrary).catch(() => {});
    const search = location.search;
    const params = new URLSearchParams(search);
    if (params.has('new')) return;
    async function restore() {
      const uploadId = params.get('audio');
      if (uploadId && !params.has('project')) {
        const uploaded = await api('/api/uploads/' + encodeURIComponent(uploadId));
        if (work.current || new URLSearchParams(location.search).get('audio') !== uploadId) return;
        initialLyricRange.current = uploaded.id;
        setAsset(uploaded); setSource(uploaded.source ? 'search' : 'upload');
        setMp3File(uploadedMp3(uploaded));
        setEnd(Math.min(30, uploaded.duration)); setInspector('direction');
        return;
      }
      const id = params.get('project') || (await studio).featuredProject;
      if (!id) return;
      const saved = await api('/api/projects/' + id);
      const [uploaded, existing] = await Promise.all([
        saved.assetId ? api('/api/uploads/' + saved.assetId) : null, api('/api/projects/' + id + '/export').catch(() => null),
      ]);
      if (work.current || location.search !== search) return;
      setAsset(uploaded); setProject(saved); setSampleId(null);
      initialLyricRange.current = uploaded && !saved.lyrics?.length ? uploaded.id : null;
      setGeneration(saved.generation?.progress ?? null);
      setMp3File(uploadedMp3(uploaded));
      setInspector('direction');
      setSource(uploaded?.source ? 'search' : 'upload'); setOffset(saved.offset);
      const endTime = uploaded ? Math.min(uploaded.duration, saved.offset + saved.frames / 24) : saved.frames / 24;
      setEnd(endTime);
      setBrief(saved.brief || '');
      if (saved.engine === 'music-mv') {
        if (directions.some(item => item.id === saved.styleId)) setStyle(saved.styleId);
        if (Object.hasOwn(settings, saved.ratio)) setRatio(saved.ratio);
        setLyricsText(saved.lyricsText || '');
        setShowLyrics(saved.showLyrics !== false);
        setTimedEdits(saved.lyrics?.length ? saved.timedLyrics || null : null);
        const storedSrt = savedSrt(saved);
        const useManual = Boolean(storedSrt || saved.lyricsText);
        if (storedSrt) setSrt({name: '已导入歌词 SRT', previous: saved.id, cues: saved.lyrics.map(([a, b, text]) =>
          ({start: a + saved.offset, end: b + saved.offset, text}))});
        setManualLyrics(useManual);
        if (saved.motionDraft && uploaded) {
          setBrief(saved.motionDraft.prompt);
          setDraftBoard(makeDraft({...saved.motionDraft, storyDirection: saved.storyDirection}, savedBoardKey(saved, uploaded.duration), saved.id));
        }
      }
      if (existing?.status === 'done') setExportJob(existing);
    }
    restore().catch(e => setError(e.message));
  }, []);

  useEffect(() => {
    if (activeMotionDraft && location.hash === '#motion-review') document.getElementById('motion-review')?.scrollIntoView();
  }, [activeMotionDraft]);

  useEffect(() => {
    if (project?.native && location.hash === '#lyric-frames') document.getElementById('lyric-frames')?.scrollIntoView();
  }, [project?.native]);

  useEffect(() => {
    if (!asset) return;
    let active = true, timer;
    const url = '/api/uploads/' + asset.id + '/transcription';
    async function check() {
      try {
        let state = await api(url);
        if (state.status === 'idle' && active) state = await api(url, {});
        if (!active) return;
        setTranscription(state);
        if (state.status === 'queued' || state.status === 'transcribing') timer = setTimeout(check, 1200);
      } catch {
        if (active) setTranscription({status: 'failed', error: '无法读取歌词识别状态，可重试'});
      }
    }
    check();
    return () => { active = false; clearTimeout(timer); };
  }, [asset]);

  async function run(label, fn) {
    if (work.current) return;
    work.current = true; setBusy(label); setError('');
    try { await fn(); }
    catch (e) { setError(e.message); }
    finally { work.current = false; setBusy(''); }
  }
  function setAudio(next) {
    const switching = Boolean(asset || project);
    audioRevision.current++;
    audition.current?.pause();
    setAuditioning(false);
    requestPause(i => i + 1);
    playingShot.current = 0;
    initialLyricRange.current = next.id;
    setRangeMode('lyrics');
    setAsset(next); setOffset(0); setEnd(Math.min(30, next.duration));
    setGeneration(null);
    setMp3File(uploadedMp3(next));
    if (switching) {
      setSrt(null); setLyricsText(''); setBrief(''); setWrittenBrief(''); setPromptEdited(false);
    }
    setDraftBoard(null); setInstruction(''); setEditScope('shot');
    setTimedEdits(null); setTranscription(next.transcription); setManualLyrics(!switching && Boolean(srt || lyricsText.trim()));
    setShowLyrics(true);
    setProject(null); setSampleId(null); setSelected(0); setExportJob(null); setSeek(null);
    prepareInspector('audio');
    history.replaceState(null, '', '?audio=' + encodeURIComponent(next.id));
  }
  function loadAudio(title, status, fetchAudio) {
    run(status, async () => {
      setLoadingMaterial({title, status});
      try { setAudio(await fetchAudio()); }
      finally { setLoadingMaterial(null); }
    });
  }
  function upload(file) {
    if (!file) return;
    setSource('upload');
    const status = /\.(?:ncm|mflac\d*|mgg\d*|qmc(?:0|3|flac|ogg))$/i.test(file.name)
      ? '正在识别并尝试解码音乐文件…' : '正在读取音频…';
    const body = new FormData(); body.append('audio', file);
    loadAudio(fileTitle(file.name), status, () => api('/api/uploads', body));
  }
  function searchSongs() {
    if (query.trim().length < 2) { setError('请输入歌名或艺人'); return; }
    run('正在搜索歌曲…', async () => {
      const found = await api('/api/songs?' + new URLSearchParams({q: query.trim(), catalog}));
      setResults(found); setSearched(true);
    });
  }
  function importSong(item) {
    loadAudio(item.title, '正在读取这首歌…', () => api('/api/songs/import', {id: item.id}));
  }
  function convertMp3() {
    run('正在转换 MP3…', async () => {
      setMp3File(await api('/api/uploads/' + asset.id + '/mp3', {}));
    });
  }
  async function loadSrt(file) {
    if (!file) return;
    if (file.size > 180000) { setError('SRT 文件须小于 180 KB'); return; }
    const revision = audioRevision.current;
    setError('');
    try {
      const contents = await simplifyText(await file.text());
      if (audioRevision.current !== revision) return;
      const cues = readSrtCues(contents);
      if (!cues.length) throw Error('请选择带时间码的 UTF-8 SRT 文件');
      const usable = asset ? cues.filter(cue => cue.start < asset.duration) : cues;
      if (!usable.length) throw Error('SRT 的时间码超出当前音频长度');
      initialLyricRange.current = null;
      setSrt({name: file.name, contents, cues});
      if (asset) {
        setRangeMode('lyrics');
        setLyricBounds(usable[0], usable[Math.min(3, usable.length - 1)]);
      } else setEnd(cues.at(-1).end);
      setLyricsText('');
      setManualLyrics(true);
    } catch (e) { if (audioRevision.current === revision) setError(e.message); }
  }
  function openPastedLyrics() {
    initialLyricRange.current = null;
    setSrt(null);
    setManualLyrics(true);
    if (asset) setRangeMode('clip');
    requestAnimationFrame(() => lyricPaste.current?.focus());
  }
  function remember(saved) {
    setProject(saved); setSampleId(null); setExportJob(null);
    setDraftBoard(null);
    history.replaceState(null, '', projectUrl(saved.id, saved.version));
  }
  function newProject() {
    if (work.current) return;
    audioRevision.current++;
    audition.current?.pause();
    setAsset(null); setProject(null); setSampleId(null); setExportJob(null);
    setGeneration(null);
    setMp3File(null);
    setOffset(0); setEnd(0); setSrt(null); setLyricsText(''); setShowLyrics(true); setBrief(''); setRatio('landscape'); setStyle(defaultDirection);
    setRangeMode('lyrics'); initialLyricRange.current = null;
    setTimedEdits(null); setTranscription(null); setManualLyrics(false);
    setPromptEdited(false); setWrittenBrief(''); setDraftBoard(null);
    setSource('search'); setQuery(''); setResults(null); setSearched(false);
    setError(''); setSelected(0); setSeek(null); setInstruction('');
    history.replaceState(null, '', projectUrl());
    prepareInspector('audio');
  }
  function directorInput() {
    const board = activeBoard || (project?.previewOnly && canOptimizeExisting && !promptEdited ? project.lyricStoryboard : undefined);
    return {assetId: asset?.id, styleId, ratio, offset, end: asset ? end : srt ? end : 12, brief: currentBrief.trim(),
      briefSource: promptEdited ? undefined : board?.sourceKey, lyricsText: manualLyrics ? lyricsText.trim() : '', showLyrics,
      srt: manualLyrics ? srt?.contents : undefined, reuseSrt: manualLyrics ? srt?.previous : undefined, timedLyrics,
      storyDirection, lyricStoryboard: board};
  }
  function retryTranscription(language) {
    run('正在启动歌词识别…', async () => {
      const state = await api('/api/uploads/' + asset.id + '/transcription', language ? {language} : {});
      setAsset({...asset, transcription: state});
      setTranscription(state);
    });
  }
  function loadLyricLibrary(file) {
    if (!file) return;
    run('正在导入歌词库…', async () => {
      const input = new FormData();
      input.append('library', file);
      if (asset) input.append('assetId', asset.id);
      setLibrary(await api('/api/lyrics/library', input));
      if (asset) setTranscription(await api('/api/uploads/' + asset.id + '/transcription'));
    });
  }
  function updateCue(index, key, value) {
    setTimedEdits(timedLyrics.map((cue, i) => i === index ? {...cue, [key]: value, times: key === 'text' ? cue.times : undefined,
      lowConfidence: false, verified: false, originalText: undefined} : cue));
  }
  function generateLyricPrompt(choice) {
    run('正在对照原版画风，解读歌词并设计配色…', async () => {
      const result = await api('/api/lyrics/prompt', {...directorInput(), brief: writtenBrief.trim(), briefSource: undefined,
        storyChoice: choice});
      setBrief(result.prompt);
      setPromptEdited(false);
      setDraftBoard(makeDraft(result, boardInputs));
    });
  }
  function optimizeExistingStoryboard() {
    run('正在用花叔艺术动画优化这版分镜…', async () => {
      const result = await api('/api/projects/' + project.id + '/motion-draft', {version: project.version});
      setBrief(result.prompt);
      setDraftBoard(makeDraft({...result, storyDirection: project.storyDirection}, boardInputs, project.id));
      requestAnimationFrame(() => document.getElementById('motion-review')?.scrollIntoView({block: 'nearest'}));
    });
  }
  function editPrompt(value) {
    setPromptEdited(true);
    setBrief(value);
    setWrittenBrief(value);
    setDraftBoard(null);
  }
  function startProject(preview = false) {
    audition.current?.pause();
    requestPause(i => i + 1);
    setSampleId(null);
    const input = {engine: 'music-mv', background: true, ...directorInput()};
    run(preview ? 'Agent 正在生成画格…' : 'Agent 生成中', async () => {
      setGeneration({kind: preview ? 'preview' : 'mv', status: 'working', startedAt: Date.now(), stage: '正在提交素材与导演提示词…'});
      requestAnimationFrame(() => document.getElementById('generation-progress')?.scrollIntoView({block: 'nearest'}));
      try {
        const initial = await api(preview ? '/api/lyric-previews' : '/api/projects', input);
        const saved = await followGeneration(initial, setGeneration);
        playingShot.current = 0;
        setSelected(0); setSeek(null); setInspector(preview ? 'direction' : 'shot'); remember(saved);
        if (preview) {
          setBrief(saved.brief);
          setPromptEdited(false);
          setDraftBoard(makeDraft({storyboard: saved.lyricStoryboard, storyDirection: saved.storyDirection}, boardInputs));
        }
        const destination = !preview || saved.audio ? 'monitor' : 'lyric-frames';
        requestAnimationFrame(() => document.getElementById(destination)?.scrollIntoView({block: 'nearest'}));
      } catch (error) {
        setGeneration(current => current?.status === 'working' ?
          {...current, status: 'failed', error: error.message, finishedAt: Date.now()} : current);
        throw error;
      }
    });
  }
  function onShot(index, frame, inspect = true) {
    audition.current?.pause();
    playingShot.current = index;
    displayedFrame.current = frame;
    setSampleId(null); setSelected(index); setSeek({frame}); setInstruction('');
    if (inspect) setInspector('shot');
  }
  function previewLyricMoment(moment) {
    const frame = Math.floor((moment.from + (moment.to - moment.from) * .65) * 24);
    const index = project.scenes.findLastIndex(scene => scene.from <= frame);
    onShot(Math.max(index, 0), frame, false);
    document.getElementById('monitor')?.scrollIntoView({block: 'nearest'});
  }
  function edit(change) {
    const background = Boolean((change.instruction || change.repair) && project.engine === 'music-mv');
    const frame = displayedFrame.current, index = playingShot.current;
    requestPause(n => n + 1);
    run(background ? '正在修改画面…' : '正在更新分镜…', async () => {
      if (background) setGeneration({kind:'edit',status:'working',startedAt:Date.now(),stage:'正在提交画面修改…'});
      try {
        const result = await api('/api/projects/' + project.id + '/edits', {version: project.version, index,
          background, scope:editScope, ...change});
        const saved = background ? await followGeneration(result,setGeneration) : result;
        remember(saved); setInstruction(''); setSeek({frame});
        if (!background) setGeneration(saved.generation?.progress || null);
      } catch (error) {
        if (background) setGeneration(current => current?.status === 'working' ?
          {...current,status:'failed',error:error.message,finishedAt:Date.now()} : current);
        throw error;
      }
    });
  }
  function exportVideo() {
    run('正在导出 MP4…', async () => {
      setExportJob({status: 'rendering'});
      try {
        let job = await api('/api/projects/' + project.id + '/exports', {});
        const {key} = job;
        while (job.status === 'rendering') {
          setExportJob(job);
          await new Promise(resolve => setTimeout(resolve, 1000));
          job = await api('/api/exports/' + key);
        }
        setExportJob(job);
      } catch (error) {
        setExportJob({status: 'failed', error: error.message});
      }
    });
  }
  function listenTo(start, stop) {
    const element = audition.current;
    if (!element || !Number.isFinite(start) || !Number.isFinite(stop) || stop <= start) return;
    requestPause(i => i + 1);
    auditionStop.current = stop;
    element.currentTime = start;
    element.play().catch(() => setError('当前浏览器无法试听该音源'));
  }
  function listen() {
    if (!audition.current.paused) audition.current.pause();
    else listenTo(offset, end);
  }
  function prepareInspector(panel) {
    setInspector(panel);
    requestAnimationFrame(() => inspectorPanel.current?.scrollIntoView({block: 'nearest'}));
  }
  function openLyricStoryboard() {
    setInspector('direction');
    requestAnimationFrame(() => {
      const editor = document.getElementById('lyrics-editor');
      const advanced = editor?.closest('details');
      if (advanced) advanced.open = true;
      editor?.scrollIntoView({block: 'nearest'});
      editor?.focus({preventScroll: true});
    });
  }
  function chooseDirection(id) {
    setStyle(id);
    prepareInspector('direction');
  }
  function showSample(id) {
    audition.current?.pause();
    setSampleId(id);
    document.getElementById('monitor')?.scrollIntoView({block: 'nearest'});
  }
  function startAt(value) {
    const next = Math.min(Math.max(0, value), asset.duration - 1);
    setOffset(next);
    if (end - next < 1) setEnd(Math.min(asset.duration, next + 30));
  }
  function endAt(value) {
    setEnd(Math.min(Math.max(offset + 1, value), asset.duration));
  }
  const invalidCues = timedLyrics?.some(cue => !Number.isFinite(cue.start) || !Number.isFinite(cue.end) ||
    cue.start < 0 || cue.end <= cue.start || cue.end > asset.duration + .001 || !cue.text.trim());
  const rangeCues = (manualLyrics ? srt?.cues : timedLyrics)?.filter(cue => cue.start < (asset?.duration ?? Infinity) &&
    Number.isFinite(cue.start) && cue.end > cue.start) || [];
  const selectedIndices = rangeCues.flatMap((cue,index) => cue.start < end - .001 && cue.end > offset + .001 ? [index] : []);
  const canPrepare = asset && Number.isFinite(offset) && Number.isFinite(end) && end - offset >= .999 && config?.configured &&
    (!transcribing || manualLyrics) && !invalidCues;
  const hasLyrics = Boolean((manualLyrics && !srt && lyricsText.trim()) || selectedIndices.length || (!asset && srt));
  const canRenderLyrics = config?.configured && hasLyrics && (asset ? canPrepare : !srt || end >= .999 && end <= 900);
  const canConfirm = canPrepare && project?.previewOnly && (matchingProject || activeBoard === project.lyricStoryboard) &&
    !promptEdited && (!activeDraft || activeBoard === project.lyricStoryboard) && project.assetId === asset.id && project.styleId === styleId &&
    project.ratio === ratio && Math.abs(project.offset-offset)<.001 && Math.abs(project.offset+project.frames/24-end)<.043;

  function setLyricBounds(first, last) {
    const duration = asset?.duration ?? last.end;
    const start = Math.min(first.start, Math.max(0, duration - 1));
    setOffset(start);
    setEnd(Math.min(duration, Math.max(start + 1, last.end)));
  }
  function chooseLyricRange(from, to) {
    initialLyricRange.current = null;
    setLyricBounds(rangeCues[from], rangeCues[to]);
    setError('');
  }
  function chooseRangeMode(mode) {
    initialLyricRange.current = null;
    setRangeMode(mode);
    if (mode === 'lyrics' && rangeCues.length) {
      if (selectedIndices.length) {
        chooseLyricRange(selectedIndices[0], selectedIndices.at(-1));
        return;
      }
      const next = rangeCues.findIndex(cue => cue.start >= end);
      const from = Math.max(0, next);
      chooseLyricRange(from, Math.min(from + 3, rangeCues.length - 1));
    }
  }
  useEffect(() => {
    if (!asset || initialLyricRange.current !== asset.id || rangeMode !== 'lyrics' || !rangeCues.length || transcribing) return;
    initialLyricRange.current = null;
    setLyricBounds(rangeCues[0], rangeCues[Math.min(3, rangeCues.length - 1)]);
  }, [asset, rangeCues, rangeMode, transcribing]);

  if (config && !config.featuredProject && !location.search) return <ReviewDemo brand={<Brand/>}/>;
  return <>
    <header className="masthead"><div className="mast-inner">
      <Brand/>
      <nav aria-label="工作台导航"><a className="nav-active" href="#workspace"><Clapperboard size={15}/> 创作台</a>
        <a href="#styles"><Layers3 size={15}/> 风格库</a></nav>
      <div className="mast-meta"><span className="engine-chip"><i/>{activeModel}</span></div>
    </div></header>

    <main id="workspace">
      <div className="work-head">
        <div className="project-heading">
          <h1 title={displayTitle}>{displayTitle}</h1>
          <div className="project-meta">
            {project && <><span className="revision mono">V{String(project.version).padStart(2, '0')}</span><span className="meta-rule"/></>}
            <span>{project ? directionName(project.styleId) || direction.name : '新建动画 · ' + direction.name}</span>
            {project && <><span className="meta-dot"/><span className="mono">{time(project.frames / 24)}</span><span className="meta-dot"/><span className="mono">{project.format?.label || '16:9'}</span></>}
          </div>
        </div>
        <div className="work-actions">
          <a className="export-button" href="/?demo=1"><Play size={15}/> 展示样片</a>
          {(project || asset) && <button className="new-project" disabled={!!busy} onClick={newProject}><Plus size={16}/> 新建 MV</button>}
          <button className="lyric-entry" type="button" aria-controls="lyrics-editor" onClick={openLyricStoryboard}><Clapperboard size={16}/> 歌词分镜</button>
        </div>
      </div>

      <div className="work-grid">
        <div className="canvas-column">
          <GenerationProgress job={generation}/>
          <Viewer project={project} direction={sample || projectDirection || direction} reference={Boolean(sample)} asset={asset}
            loadingMaterial={loadingMaterial} lyricsStatus={transcriptionLabel} lyricsPending={transcribing || (!transcription && Boolean(asset))}
            stage={generation?.status === 'working' ? generation.stage : undefined}
            exportAction={project && (!project.previewOnly || project.audio) &&
              (exported ? <a className="export-button" download={displayTitle + '.mp4'} href={exported.url}><ArrowDownToLine size={17}/> 下载 MP4</a> :
                exportJob?.status === 'rendering' ?
                  <span className="export-button export-progress" role="status"><LoaderCircle className="spinner" size={16}/>
                    {exportJob.progress == null ? '准备导出…' : '导出中 ' + exportJob.progress + '%'}</span> :
                  <button className="export-button" disabled={!!busy} onClick={exportVideo}><ArrowDownToLine size={17}/>
                    {project.previewOnly ? '导出预览 MP4' : '导出 MP4'}</button>)}
            exportError={exportJob?.status === 'failed' ? exportJob.error || '导出失败，请重试' : ''}
            onPrepare={() => prepareInspector(asset ? 'direction' : 'audio')}
            onReturn={() => { if (project) onShot(selected, shot?.from || 0); else setSampleId(null); }}
            selected={selected} seekRequest={seekRequest} pauseRequest={pauseRequest} onError={setError} onPosition={reportPosition}/>
          <CompletedGeneration job={generation}/>
          {!sample && project?.generation?.quality?.status === 'needs-review' && <details className="panel completed-generation review-findings">
            <summary>画格审查 · {project.generation.quality.issues?.length ?? 0} 处待确认 <ChevronDown size={13}/></summary>
            <ul>{project.generation.quality.issues?.map(issue => <li key={issue.shot + issue.problem}>
              <button type="button" className="text-button" onClick={() => {
                const index = issue.shot - 1;
                if (project.scenes[index]) onShot(index, project.scenes[index].from, false);
              }}>查看镜头 {issue.shot}</button>
              <span>{issue.problem}</span>
            </li>)}</ul>
          </details>}
          <Timeline asset={asset} project={project} offset={Number(offset)} end={Number(end)} selected={selected} onShot={onShot}
            playhead={playhead} reference={Boolean(sample)}/>
          {activeMotionDraft && <MotionReview draft={activeMotionDraft} project={activeMotionDraft.sourceProject === project?.id ? project : null} onMoment={previewLyricMoment}/>}
          {project?.native && <LyricBoard board={project.lyricStoryboard} project={project} onMoment={previewLyricMoment}/>}
          <section id="styles" className="style-library" ref={styleLibrary} aria-labelledby="styles-title">
            <div className="section-head"><div className="panel-label"><Film size={16}/><h2 id="styles-title">画风样片</h2></div><span className="mono">10 种画风</span></div>
            <div className="style-grid">{directions.map(item => <div className="style-tile" key={item.id}>
              <button type="button" aria-pressed={styleId === item.id} aria-label={'采用' + item.name + '画风'}
                className="style-card" onClick={() => chooseDirection(item.id)} disabled={!!busy}>
                <img loading="lazy" src={item.cover} alt=""/><span className="style-card-text"><strong>{item.name}</strong><small>{item.detail}</small></span>
                {styleId === item.id && <span className="chosen-mark"><Check size={13}/></span>}
              </button>
              <button type="button" className="sample-button" aria-label={'查看' + item.name + '画风参考'}
                onClick={() => showSample(item.id)} disabled={!!busy}><Play size={12}/> 画风参考</button>
            </div>)}</div>
          </section>
        </div>

        <aside className="control-column panel inspector" ref={inspectorPanel} aria-label="创作设置">
          <div className="panel-top inspector-top"><div className="panel-label"><SlidersHorizontal size={16}/><h2>创作设置</h2></div></div>
          <div className="inspector-tabs" aria-label="设置面板">
            <button type="button" aria-controls="inspect-audio" aria-pressed={inspector === 'audio'} onClick={() => setInspector('audio')}><Music2 size={15}/> 素材</button>
            <button type="button" aria-controls="inspect-direction" aria-pressed={inspector === 'direction'} onClick={() => setInspector('direction')}><Sparkles size={15}/> 导演</button>
            <button type="button" aria-controls="inspect-shot" aria-pressed={inspector === 'shot'} disabled={!project} onClick={() => setInspector('shot')}><Clapperboard size={15}/> 镜头</button>
          </div>
          <section id="inspect-audio" className="tool-panel" hidden={inspector !== 'audio'} aria-label="歌曲素材">
            <fieldset className="tool-body" disabled={!!busy}>
              <div className="segments" aria-label="歌曲来源">
                <button type="button" aria-pressed={source === 'search'} onClick={() => setSource('search')}><Search size={15}/> 在线搜索</button>
                <button type="button" aria-pressed={source === 'upload'} onClick={() => setSource('upload')}><UploadCloud size={16}/> 本地上传</button>
              </div>
              {source === 'search' && <>
                <label className="catalog-choice">搜索来源
                  <select value={catalog} onChange={e => {setCatalog(e.target.value); setSearched(false); setResults(null); setError('');}}>
                    <option value="music-library">音乐库</option>
                    <option value="other">其他目录</option>
                  </select>
                </label>
                <form className="search-form" onSubmit={e => {e.preventDefault(); searchSongs();}}>
                  <div className="search-field"><Search size={16}/><input aria-label="歌名或艺人" placeholder="输入歌名或艺人" value={query} maxLength={120} onChange={e => setQuery(e.target.value)}/></div>
                  <button className="search-button" type="submit">搜索</button>
                </form>
                <SearchResults results={results} searched={searched} onImport={importSong}/>
              </>}
              <input type="file" hidden ref={audioInput} accept="audio/*,.mp3,.wav,.m4a,.flac,.ncm,.mflac,.mflac0,.mflac1,.mgg,.mgg0,.mgg1,.qmc0,.qmc3,.qmcflac,.qmcogg,.ogg,.oga,.opus" onChange={e => {upload(e.target.files[0]); e.target.value='';}}/>
              {asset && <div className="attached">
                <div className="asset-heading"><strong>{asset.source ? '当前音频' : '我的音频'}</strong>
                  {!project && <span role="status"><Check size={13}/>{asset.importMethod === 'qq-linked' ? '已匹配同源音频' :
                    ['qq-decoded', 'ncm-decoded'].includes(asset.importMethod) ? '已自动解码' : asset.source?.expiresAt ? '在线素材已就绪' :
                      asset.source ? '导入成功' : '上传成功'}</span>}</div>
                {transcriptionLabel && <div className="transcription-status" role="status">{transcribing && <LoaderCircle size={13} className="spinner"/>}{transcriptionLabel}</div>}
                <div className="track-line"><span className="track-icon"><Music2 size={17}/></span><div><strong title={asset.name}>{songTitle(asset)}</strong>
                  <small>{asset.source?.artist ? asset.source.artist + ' · ' : ''}{time(asset.duration)}{asset.source?.expiresAt ? ' · 临时音源' : ''}</small></div>
                  <button className="icon-button" type="button" aria-label={auditioning ? '暂停试听' : '试听片段'} onClick={listen}>
                    {auditioning ? <Pause size={17}/> : <Headphones size={17}/>}
                  </button>
                </div>
                <audio ref={audition} src={asset.url} preload="auto" onPlay={() => setAuditioning(true)} onPause={() => setAuditioning(false)}
                  onTimeUpdate={e => { if (e.currentTarget.currentTime >= auditionStop.current) e.currentTarget.pause(); }}/>
                <div className="trim-heading mp3-actions"><span>音频文件</span>
                  {mp3File ? <a className="text-button" href={mp3File.url} download={mp3File.name}><ArrowDownToLine size={14}/> 下载 MP3</a>
                    : <button className="text-button" type="button" onClick={convertMp3}><ArrowDownToLine size={14}/> 转为 MP3</button>}
                </div>
                {asset.source?.license && <a className="license-link" href={asset.source.licenseUrl || asset.source.url} target="_blank" rel="noreferrer">{asset.source.license}<ExternalLink size={11}/></a>}
                <button className="next-step" type="button" onClick={() => prepareInspector('direction')}>选择画面范围<ChevronDown size={14}/></button>
              </div>}
              <button type="button" className={'drop' + (dragging ? ' drag-over' : '') + (asset ? ' compact' : '')}
                onClick={() => audioInput.current.click()} onDragOver={e => {e.preventDefault(); setDragging(true);}}
                onDragLeave={() => setDragging(false)} onDrop={e => {e.preventDefault(); setDragging(false); upload(e.dataTransfer.files[0]);}}>
                <UploadCloud size={20}/>
                <span><strong>{asset ? '更换本地音频' : '拖拽音频或点击上传'}</strong><small>常用音频、NCM 及兼容的 MFLAC / MGG / QMC · 80 MB 以内</small></span>
              </button>
            </fieldset>
          </section>

          <section id="inspect-direction" className="tool-panel director" hidden={inspector !== 'direction'} aria-label="导演设定">
            <fieldset className="tool-body" disabled={!!busy}>
              {asset && <div className="director-track"><Music2 size={14}/><strong title={asset.name}>{songTitle(asset)}</strong>
                <button className="text-button" onClick={() => setInspector('audio')}>素材</button></div>}
              <button type="button" className="chosen-style" onClick={() => styleLibrary.current?.scrollIntoView({block:'start', behavior:'smooth'})}>
                <img src={direction.cover} alt=""/>
                <span><small>画面风格</small><strong>{direction.name}</strong></span><ChevronDown size={14}/>
              </button>
              {asset && <RangePicker mode={rangeMode} onMode={chooseRangeMode} cues={rangeCues}
                startIndex={selectedIndices[0] ?? (rangeCues.length ? 0 : '')}
                endIndex={selectedIndices.at(-1) ?? (rangeCues.length ? Math.min(3,rangeCues.length-1) : '')}
                onLyrics={chooseLyricRange} offset={offset} end={end} onStart={startAt} onEnd={endAt}
                onWhole={()=>{setOffset(0);setEnd(asset.duration);}} duration={asset.duration}/>}
              {asset && <div className="lyric-selection" id="lyrics-editor" tabIndex={-1}>
                <div className="brief-label"><strong>所选歌词</strong><span className="mono">{selectedIndices.length ? selectedIndices.length+' 句' : ''}</span></div>
                <p className="lyrics-note" role="status">{manualLyrics ? (srt ? '采用 SRT 时间码' : '手动歌词 · 按片段均分时间') :
                  transcription?.online ? (transcribing ? '已找到华语歌词，正在核对演唱时间…' :
                    transcription.online.aligned ? '已匹配华语歌词 · 已用演唱校准参考时间' : '已匹配华语歌词 · 使用参考时间，请试听核对') :
                  (transcriptionLabel || '上传歌曲后会自动查找歌词')}</p>
                {timedEdits && !manualLyrics && transcription?.online && <button type="button" className="text-button"
                  onClick={()=>setTimedEdits(null)}>使用最新匹配歌词</button>}
                {selectedIndices.length ? <ol>{selectedIndices.slice(0,4).map(index=><li key={index}>
                  <time>{time(rangeCues[index].start)}</time><span>{rangeCues[index].text}</span>
                </li>)}</ol> : (!transcribing && rangeCues.length > 0 && <p className="lyrics-note">所选片段没有歌词。<button type="button" className="text-button"
                  onClick={()=>chooseRangeMode('lyrics')}>改用歌词范围</button></p>)}
              </div>}
              <div className="quick-lyrics" id={asset ? undefined : 'lyrics-editor'} tabIndex={-1}>
                <input hidden ref={srtInput} type="file" accept=".srt" onChange={e => {loadSrt(e.target.files[0]); e.target.value='';}}/>
                <div className="quick-lyrics-actions">
                  <button className="text-button" type="button" onClick={() => srtInput.current.click()}>
                    <UploadCloud size={15}/> {srt && manualLyrics ? '更换 SRT' : '导入 SRT'}</button>
                  <button className="text-button" type="button" onClick={openPastedLyrics}>粘贴歌词</button>
                  {recognizedLyrics?.length > 0 && manualLyrics && <button className="text-button" type="button" onClick={() => {
                    setManualLyrics(false);
                    setRangeMode('lyrics');
                  }}>使用识别歌词</button>}
                </div>
                {srt && manualLyrics && <div className="quick-lyric-source">
                  <span title={srt.name}>{srt.name}</span>
                  <button className="icon-button remove-srt" type="button" aria-label="移除歌词文件" onClick={() => setSrt(null)}><X size={15}/></button>
                </div>}
                {manualLyrics && !srt && <>
                  <textarea ref={lyricPaste} id="lyrics" aria-label="手动歌词" placeholder="每行一句" rows="3" maxLength={12000} value={lyricsText}
                    onChange={e => setLyricsText(e.target.value)}
                    onBlur={e=>{const before=e.target.value; simplifyText(before).then(value=>setLyricsText(text=>text===before?value:text)).catch(()=>{});}}/>
                  <p className="lyrics-note">按句均分时间。需要精确时间时，可导入 SRT。</p>
                </>}
              </div>
              <StoryChoices direction={storyDirection} onPick={canPrepare && hasLyrics ? generateLyricPrompt : undefined}/>
              <details className="director-extras">
                <summary>高级选项</summary>
              <div className="setting-row ratio-row"><span>成片画幅</span><div className="ratio-options" aria-label="成片画幅">
                {Object.entries(settings).map(([id, item]) => <button type="button" key={id} aria-pressed={ratio === id} onClick={() => setRatio(id)}>
                  <i className={id} aria-hidden="true"/>{item.label}</button>)}
              </div></div>
              <div className="lyrics-editor" aria-label="歌词分镜">
                <div className="brief-label"><span>歌词</span><label className="lyrics-toggle">
                  <input type="checkbox" checked={showLyrics} onChange={e => setShowLyrics(e.target.checked)}/>用歌词作字幕</label></div>
                {manualLyrics && srt && <div className="transcription-status"><Check size={13}/>已使用导入的字幕时间码</div>}
                {asset && !manualLyrics && !transcribing && ['done','failed','idle'].includes(transcription?.status) &&
                  <button className="text-button" type="button" onClick={() => retryTranscription('zh')}><RotateCcw size={14}/> 按中文重新识别</button>}
                <div className="lyrics-library">
                  <div className="brief-label"><strong>歌词校对库</strong><span className="mono">{library ? library.total + ' 首' : ''}</span></div>
                  <input hidden ref={libraryInput} type="file" accept=".json,.jsonl,.ndjson,.lrc" onChange={e => {loadLyricLibrary(e.target.files[0]); e.target.value='';}}/>
                  <button className="text-button" type="button" onClick={() => libraryInput.current.click()}><UploadCloud size={15}/> 导入歌词库</button>
                  <p>支持 JSON、JSONL、LRC。匹配歌曲后按唱词校对，用音频识别的时间码。</p>
                  {library?.imported && <p role="status">已导入 {library.imported} 首{library.skipped ? '，跳过 ' + library.skipped + ' 条无效记录' : ''}。</p>}
                  {asset && libraryMatch && <p role="status">{libraryMatch.confirmed
                    ? '已用《' + libraryMatch.title + '》校对 ' + libraryMatch.confirmed + ' 句，修正 ' + libraryMatch.corrected + ' 句。'
                    : '已匹配《' + libraryMatch.title + '》，待获得足够的演唱时间证据。'}</p>}
                  {asset && library?.total > 0 && transcription?.status === 'done' && !libraryMatch && <p>库中暂无匹配的歌名和歌手。</p>}
                  {timedEdits && !manualLyrics && libraryMatch?.corrected > 0 && <button className="text-button" type="button"
                    onClick={() => setTimedEdits(null)}>改用校对库结果</button>}
                </div>
                {timedLyrics?.length ? <>
                  <div className="timed-lyrics" aria-label="识别歌词时间轴">
                    {timedLyrics.map((cue, index) => <div className="timed-cue" key={index}>
                      <div className="cue-times">
                        <button className="icon-button" type="button" aria-label={'试听第 ' + (index + 1) + ' 句'} onClick={() => listenTo(cue.start, cue.end)}><Play size={13}/></button>
                        <ClockField label={'第 '+(index+1)+' 句起点'} value={cue.start} onCommit={value=>updateCue(index,'start',value)}/>
                        <span>–</span><ClockField label={'第 '+(index+1)+' 句终点'} value={cue.end} onCommit={value=>updateCue(index,'end',value)}/>
                        {cue.lowConfidence && <small title="识别置信度较低">待核对</small>}
                        {cue.verified && <small title={cue.originalText ? '识别原文：' + cue.originalText : '已与参考歌词比对'}>已校对</small>}
                        <button className="icon-button remove-cue" type="button" aria-label={'删除第 ' + (index + 1) + ' 句'}
                          onClick={() => setTimedEdits(timedLyrics.filter((_, i) => i !== index))}><X size={13}/></button>
                      </div>
                      <input type="text" aria-label={'第 ' + (index + 1) + ' 句歌词'} value={cue.text} maxLength={300}
                        onChange={e => updateCue(index, 'text', e.target.value)}
                        onBlur={e=>{
                          const before = e.target.value, revision = audioRevision.current;
                          simplifyText(before).then(value => {
                            if (audioRevision.current === revision && value !== before) {
                              setTimedEdits(rows => (rows ?? timedLyrics).map((row, i) => i === index && row.text === before ? {...row, text:value} : row));
                            }
                          }).catch(() => {});
                        }}/>
                    </div>)}
                  </div>
                  <p className="lyrics-note">{invalidCues ? '检查歌词文字和起止时间。' : '按分:秒显示，可逐句试听和校正。'}</p>
                </> : null}
              </div>
              <div className="brief-label"><label htmlFor="brief">动画提示词</label>
                <button className="text-button" type="button" disabled={!currentBrief} onClick={() => editPrompt('')}>一键清空</button></div>
              <textarea id="brief" placeholder="一句话写主角、场景和关键动作" rows="2" value={currentBrief} maxLength={1000} onChange={e => editPrompt(e.target.value)}/>
              <button className="text-button" type="button" disabled={!canPrepare || !hasLyrics} onClick={() => generateLyricPrompt()}>仅生成可编辑提示词</button>
              {asset && !hasLyrics && <button className="text-button" type="button" disabled={!canPrepare} onClick={()=>startProject()}>生成无歌词 MV</button>}
              {activeMotionDraft ? <a className="text-button" href="#motion-review">对照镜头优化稿<Clapperboard size={14}/></a> : <LyricBoard board={activeBoard}/>}
              {activeDraft?.motionStatus === 'unavailable' && <p className="lyrics-note">镜头优化尚未完成，点击「仅生成可编辑提示词」重试。</p>}
              {staleMotionDraft && <p className="lyrics-note">歌词、片段或画风已变更，请更新镜头优化稿。</p>}
              {canOptimizeExisting && !activeMotionDraft && !promptEdited && <button className="lyric-design" type="button" disabled={!!busy || !config?.configured}
                onClick={optimizeExistingStoryboard}><Clapperboard size={15}/> 优化这版分镜</button>}
              {project?.native && project.lyricStoryboard && <a className="text-button" href="#lyric-frames">查看成片歌词画格<Film size={14}/></a>}
              <ProductionDetails project={project}/>
              </details>
            </fieldset>
          </section>
          {project && <section id="inspect-shot" className="tool-panel edit-panel" hidden={inspector !== 'shot'} aria-label="镜头编辑">
            <fieldset className="tool-body" disabled={!!busy}>
              <h3 className="inspector-shot-title">{shot?.title}</h3>
              {project.character?.name && <div className="character"><small>角色设定</small><strong>{project.character.name}</strong><p>{project.character.description}</p></div>}
              {shot?.sync && <div className="character"><small>歌曲同步</small><p>{shot.sync}</p></div>}
              {project.theme && <p className="theme">{project.theme}</p>}
              {project.native && <button className="lyric-design" type="button" disabled={!config?.configured}
                onClick={() => edit({repair:'character-motion'})}><Sparkles size={15}/> 修复整段人物动作</button>}
              {project.previous && <div className="edit-row"><button onClick={() => edit({undo: true})}><RotateCcw size={14}/> 撤销</button></div>}
              <form className="ai-revision" onSubmit={event=>{event.preventDefault();if(instruction.trim())edit({instruction});}}>
                {project.native && <label className="revision-scope">修改范围
                  <select aria-label="修改范围" value={editScope} onChange={e=>setEditScope(e.target.value)}>
                    <option value="shot">当前镜头</option><option value="all">整段画面</option>
                  </select>
                </label>}
                <div className="edit-row ai-edit"><input aria-label="AI 修改指令" placeholder="要改哪里？" maxLength={1000} value={instruction}
                  onFocus={()=>requestPause(n=>n+1)} onChange={e => setInstruction(e.target.value)}/>
                  <button type="submit" disabled={(!asset && !project.native) || !instruction.trim() || !config?.configured}>
                    {generation?.kind === 'edit' && generation.status === 'working' && <LoaderCircle size={14} className="spinner"/>}
                    {generation?.kind === 'edit' && generation.status === 'working' ? '修改中' : 'AI 修改'}</button></div>
              </form>
              {generation?.kind === 'edit' && <p className="revision-status" role="status">
                {generation.status === 'done' ? '修改已保存 · V' + String(project.version).padStart(2,'0') :
                  generation.status === 'failed' ? generation.error : generation.stage}
              </p>}
            </fieldset>
          </section>}
          <div className="inspector-footer">
            {error && <div className="error" role="alert">{error}</div>}
            {inspector === 'direction' && <button className="generate" disabled={!canRenderLyrics || !!busy} type="button" onClick={() => startProject(true)}>
              {busy ? <LoaderCircle className="spinner" size={17}/> : <Sparkles size={17}/>}
              {busy || '根据歌词描绘画面'}
            </button>}
            {inspector === 'direction' && canConfirm && <button className="next-step" disabled={!!busy} type="button" onClick={() => startProject()}>
              确认预览并生成 MV<ChevronDown size={14}/>
            </button>}
            {config && !config.configured && <p className="support">服务端模型密钥待配置</p>}
            {exported && <div className="delivered">
              {exported.review && <a href={exported.review} target="_blank" rel="noreferrer">逐帧接触表<ExternalLink size={13}/></a>}
              {project?.credits && <a download href={'/api/projects/' + project.id + '/credits'}>音源署名<ArrowDownToLine size={13}/></a>}
            </div>}
          </div>
        </aside>
      </div>
    </main>
  </>;
}

const demo = new URLSearchParams(location.search).get('demo');
createRoot(document.getElementById('root')).render(demo === 'ferry' ? <ReviewDemo brand={<Brand/>}/> :
  demo !== null ? <SampleShowcase brand={<Brand/>}/> : <App/>);
