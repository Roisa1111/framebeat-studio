import React, {useEffect, useRef, useState} from 'react';
import {ArrowDownToLine, Clapperboard, Film, Play, Plus} from 'lucide-react';
import {readSrtCues} from './lyric-range';

const media = '/demo/';
const showcase = {title: '天龙八部之宿敌', hostedOrigin: 'https://dgu8891.lol'};
const moments = [
  {image: 'river.jpg', emotion: '夜里独行，安静而稍有迟疑',
    action: '旅人从船头提起一盏灯，朱红倒影在靛青水面展开。'},
  {image: 'market.jpg', emotion: '看见方向，步子有了着落',
    action: '镜头随灯抬高，沿岸灯市显出来。近处的一点暖色接住远处的灯。'},
];

function timestamp(seconds) {
  const ticks = Math.round(seconds * 100);
  return '00:' + String(Math.floor(ticks / 100)).padStart(2, '0') + '.' + String(ticks % 100).padStart(2, '0');
}

function DemoMast({brand, review = false}) {
  return <header className="masthead">
    <div className="mast-inner review-mast">
      {brand}
      <nav aria-label="工作台导航">
        <a className="nav-active" href={review ? '/?demo=ferry' : '/?demo=1'} aria-current="page">
          <Film size={15}/> {review ? '评审演示' : '展示样片'}
        </a>
        <a href="/?new=1"><Clapperboard size={15}/> 创作台</a>
      </nav>
    </div>
  </header>;
}

export function SampleShowcase({brand}) {
  const video = useRef();
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [base, setBase] = useState(media);
  const movie = base + 'sudi.mp4';
  function recoverPlayback() {
    if (base === media && location.origin !== showcase.hostedOrigin) {
      setBase(showcase.hostedOrigin + media);
    } else {
      setFailed(true);
    }
  }
  useEffect(() => { document.title = showcase.title + ' · Framebeat Studio'; }, []);
  return <>
    <DemoMast brand={brand}/>
    <main className="review-main">
      <div className="work-head">
        <div className="project-heading">
          <h1>{showcase.title}</h1>
          <div className="project-meta"><span>许嵩</span><span className="meta-dot"/><span>像素武侠 MV</span></div>
        </div>
      </div>
      <section className="panel review-film" aria-label="完整 MV">
        <div className="review-screen">
          <video key={base} ref={video} src={movie} poster={base + 'sudi-poster.jpg'} controls playsInline preload="metadata"
            aria-label={showcase.title + '完整影片'} onPlay={() => {setStarted(true); setFailed(false);}}
            onError={recoverPlayback}/>
          {!started && !failed && <button type="button" className="big-play" aria-label={'播放' + showcase.title}
            onClick={() => video.current.play().catch(error => {if (error.name !== 'AbortError') recoverPlayback();})}><Play size={21} fill="currentColor"/></button>}
        </div>
        {failed && <p className="review-error" role="alert">样片暂时无法播放。 <a href="/?demo=ferry">播放《渡口灯市》</a></p>}
      </section>
    </main>
  </>;
}

export function ReviewDemo({brand}) {
  const video = useRef();
  const [cues, setCues] = useState([]);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch(media + 'ferry.srt', {signal: controller.signal}).then(response => {
      if (!response.ok) throw Error('字幕载入失败');
      return response.text();
    }).then(value => {
      const result = readSrtCues(value);
      if (result.length !== moments.length) throw Error('字幕与分镜数量不一致');
      setCues(result);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, []);
  const selected = cues.findLastIndex(cue => position >= cue.start);
  function seek(cue) {
    video.current.pause();
    video.current.currentTime = cue.start;
    setPosition(cue.start);
  }

  return <>
    <DemoMast brand={brand} review/>
    <main className="review-main">
      <div className="work-head">
        <div className="project-heading">
          <p className="review-kicker">歌词分镜演示</p>
          <h1>渡口灯市</h1>
          <p className="review-intro">点一句歌词，看看情绪怎样变成画面。</p>
        </div>
        <a className="new-project" href="/?new=1"><Plus size={16}/> 用自己的歌创作</a>
      </div>
      <div className="review-grid">
        <section className="panel review-film" aria-label="渡口灯市样片">
          <div className="panel-top">
            <div className="panel-label"><Film size={16}/><h2>有声样片</h2></div>
            <a className="export-button" download="渡口灯市.mp4" href={media + 'ferry.mp4'}><ArrowDownToLine size={16}/> 下载 MP4</a>
          </div>
          <div className="review-screen">
            <video ref={video} src={media + 'ferry.mp4'} poster={media + 'poster.jpg'} controls playsInline preload="metadata"
              aria-label="渡口灯市影片"
              onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
              onError={() => setError('视频暂时无法播放，可下载 MP4 查看。')}/>
            {!playing && <button type="button" className="big-play" aria-label="播放渡口灯市"
              onClick={() => video.current.play().catch(() => setError('视频暂时无法播放，可下载 MP4 查看。'))}>
              <Play size={21} fill="currentColor"/>
            </button>}
          </div>
          <p className="review-film-note">浮世绘 · 8 秒 · 配乐与手工标注的 SRT 时间轴</p>
        </section>
        <section className="panel review-cues" aria-labelledby="review-lyrics-title">
          <div className="panel-top"><div className="panel-label"><Clapperboard size={16}/><h2 id="review-lyrics-title">歌词与画面</h2></div></div>
          <ol>
            {cues.map((cue, index) => <li key={cue.start}>
              <button type="button" className="review-cue" aria-pressed={selected === index} onClick={() => seek(cue)}>
                <img src={media + moments[index].image} alt=""/>
                <span className="review-cue-body">
                  <span className="review-cue-time mono"><Play size={11}/>{timestamp(cue.start)}–{timestamp(cue.end)}</span>
                  <strong>{cue.text}</strong>
                  <span className="review-emotion">{moments[index].emotion}</span>
                  <span className="review-cue-action">{moments[index].action}</span>
                </span>
              </button>
            </li>)}
          </ol>
          {error && <p className="review-error" role="alert">{error}</p>}
          <div className="review-sources">
            <a download="渡口灯市.wav" href={media + 'ferry.wav'}>音频素材<ArrowDownToLine size={13}/></a>
            <a download="渡口灯市.srt" href={media + 'ferry.srt'}>SRT<ArrowDownToLine size={13}/></a>
          </div>
        </section>
      </div>
    </main>
  </>;
}
