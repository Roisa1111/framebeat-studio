import fs from 'node:fs/promises';
import path from 'node:path';
import {loadArtwork} from './skill-director.js';
import {collageRuntime} from './collage-runtime.js';
import {figureMotionRuntime} from './figure-motion.js';
import {figureStyles, storyFiguresRuntime} from './story-figures.js';
import {selectedStory} from './story-direction.js';
import {pixelCastRuntime} from './pixel-cast.js';
import {pixelStageRuntime} from './pixel-stage.js';

const official = path.resolve('vendor/music-mv');
const kit = fs.readFile(path.join(official, 'templates/mv/kit.js'), 'utf8').then(source =>
  source.replace("preview = q.has('preview') || !navigator.webdriver",
    "preview = !window.FRAMEBEAT_EMBED && (q.has('preview') || !navigator.webdriver)")
    .replace('L = MV.lyricAt(t);', 'L = MV.lyricAt(t, window.FRAMEBEAT_LYRIC_TIMING);'));
const print = fs.readFile(path.join(official, 'examples/ukiyoe/scene.html'), 'utf8').then(example => {
  const start = example.indexOf('const TILE =');
  const end = example.indexOf('const deckY =');
  if (start < 0 || end <= start) throw Error('music-mv 原始版画工具未找到');
  // Keep the original paper, wood grain, ink-transfer and engraving routines.
  // Supply this project's canvas dimensions and shape plates in place of the example's scenery.
  const core = example.slice(start, end).replace(/const KV = [^\n]+;/, 'const KV = 1;');
  return `(function () {
    const LW = W, LH = H, margin = Math.round(Math.min(W, H) * .027);
    const IA = {x: margin, y: margin, w: W - 2 * margin, h: H - 2 * margin};
    ${core}
    let prepared = false;
    function ready() {
      if (prepared) return;
      makeTiles();
      makePaper();
      prepared = true;
    }
    function bake(objects, transparent = false) {
      ready();
      const color = mk(PW, PH), cs = color.getContext('2d'), main = mk(PW, PH), ks = main.getContext('2d');
      for (const part of objects) {
        if (part.sil) {
          for (const surface of [cs, ks]) {
            lt(surface);
            surface.globalCompositeOperation = 'destination-out';
            if (typeof part.sil === 'function') part.sil(surface);
            else surface.fill(part.sil);
            reset(surface);
          }
        }
        for (const layer of part.plates || []) plate(cs, layer);
        if (part.key) {
          ks.save();
          lt(ks);
          ks.fillStyle = ks.strokeStyle = C.sumi;
          part.key(ks);
          ks.restore();
          reset(ks);
        }
      }
      texture(ks, [0, 0, PW, PH], 'projectKey', 0, 0, .24, 0, 0);
      const scene = mk(PW, PH), ctx = scene.getContext('2d');
      if (!transparent) ctx.drawImage(PAPER, 0, 0);
      ctx.globalCompositeOperation = transparent ? 'source-over' : 'multiply';
      ctx.drawImage(color, 0, 0);
      ctx.drawImage(main, 0, 0);
      return scene;
    }
    window.Ukiyoe = {ready, bake, carve, field, inkStroke, inkLoop, line, cr, toPath, ellPts, ribbon, wipe, rectKey};
  })();`;
});

const literal = data => JSON.stringify(data).replace(/</g, '\\u003c');
const script = code => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';

function childRuntime() {
  const art = window.musicMvScene;
  if (!art || typeof art.draw !== 'function') throw Error('musicMvScene.draw is missing');
  if (window.Ukiyoe) Ukiyoe.ready();
  function shotAt(t) {
    let index = SCENES.findLastIndex(shot => shot.from / FPS <= t);
    if (index < 0) index = 0;
    const current = SCENES[index], end = (SCENES[index + 1]?.from ?? Math.round(DURATION * FPS)) / FPS;
    const start = current.from / FPS, local = Math.max(0, t - start);
    return {...current, index, local, start, end, progress: Math.min(1, local / Math.max(1 / FPS, end - start)),
      previous: index ? {...SCENES[index - 1], index: index - 1, local: t - SCENES[index - 1].from / FPS} : null};
  }
  function applyCamera(g, shot) {
    if (!shot.cameraEdited || shot.motion === 'still') return;
    const amount = MV.ease.inOut(shot.progress);
    const scale = shot.motion === 'push' ? 1 + amount * .16 : shot.motion === 'pull' ? 1.16 - amount * .16 : 1.12;
    const shift = shot.motion === 'left' ? -(amount - .5) * .10 : shot.motion === 'right' ? (amount - .5) * .10 : 0;
    g.translate(W * (.5 + shift), H * .5);
    g.scale(scale, scale);
    g.translate(-W * .5, -H * .5);
  }
  const paperLayers = [];
  async function paintScene(g, t, shot) {
    g.save();
    try {
      applyCamera(g, shot);
      if (VERIFY_CAST) {
        FigureMotion.beginFrame();
        window.PixelCast?.beginFrame();
      }
      await art.draw(g, t, shot);
      if (VERIFY_CAST && shot.progress >= .30 && shot.progress <= .72) {
        const missing = shot.visual?.onScreen?.find(id => !
          (window.PixelCast ? window.PixelCast.saw(id, g) : FigureMotion.saw(id)));
        if (missing) throw Error('第 ' + (shot.index + 1) + ' 镜中段缺少已排定的角色 ' + missing);
      }
    } finally {
      g.restore();
    }
    const tone = SCENE_LIGHT[shot.index];
    if (tone) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'screen';
      if (tone.screen) {
        g.globalAlpha = tone.screen;
        g.drawImage(g.canvas, 0, 0);
      }
      const offset = typeof tone === 'number' ? tone : tone.offset;
      if (offset) {
        g.globalAlpha = offset;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      }
      g.restore();
    }
  }
  async function paintPaperLayer(index, time, shot) {
    const layer = paperLayers[index] ??= document.createElement('canvas');
    if (layer.width !== W || layer.height !== H) {
      layer.width = W;
      layer.height = H;
    }
    const context = layer.getContext('2d');
    context.clearRect(0, 0, W, H);
    await paintScene(context, time, shot);
    return g => g.drawImage(layer, 0, 0, W, H);
  }
  function overlay(g, t, shot) {
    const line = MV.lyricAt(t, window.FRAMEBEAT_LYRIC_TIMING);
    if (!shot.caption && !line) return;
    if (line && USE_AUTHORED_LYRICS && typeof art.overlay === 'function') {
      art.overlay(g, t, {...shot, lyric: line});
      return;
    }
    if (line && USE_PAPER_COLLAGE) {
      PaperCollage.caption(g, line, t);
      return;
    }
    const text = line?.chars?.map(char => char.ch).join('') || shot.caption;
    if (window.Ukiyoe && text && [...text].length <= 24 && !text.includes('\n')) {
      const chars = [...text], unit = Math.min(W, H), size = Math.min(unit * .039, H * .53 / (chars.length * 1.24));
      const x = W - unit * .104, top = H * .134, side = size * .78;
      const height = size * (1.2 + chars.length * 1.2);
      g.fillStyle = '#efdfba';
      g.fillRect(x - side, top, side * 2, height);
      g.fillStyle = '#312923';
      Ukiyoe.rectKey(g, x - side, top, side * 2, height, 1.05, 142);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '600 ' + size + 'px "Songti SC","Noto Serif CJK SC",serif';
      const visible = line?.timed ? line.chars.filter(char => char.t0 <= t).reduce((count, char) => count + [...char.ch].length, 0)
        : line ? Math.ceil((t - line.start + .16) / .105) : chars.length;
      chars.slice(0, visible).forEach((letter, i) => g.fillText(letter, x, top + size * (1.14 + i * 1.2)));
      return;
    }
    if (line) {
      MV.drawLyric(g, t);
    } else {
      g.font = '600 ' + Math.round(Math.min(W,H) * .035) + 'px system-ui';
      g.textAlign = 'center';
      g.shadowColor = '#1d1915';
      g.shadowBlur = 7;
      g.fillStyle = '#fffbef';
      g.fillText(text, W * .5, H * .846, W * .84);
    }
  }
  MV.page({
    W, H, fps: FPS, duration: DURATION,
    ready: art.ready,
    async draw(g, t) {
      const shot = shotAt(t);
      const cut = PAPER_TRANSITIONS.find(transition => t >= transition.start && t < transition.end);
      if (!cut) return paintScene(g, t, shot);
      const arrival = shotAt(cut.end);
      const from = await paintPaperLayer(0, t, shot);
      const to = await paintPaperLayer(1, cut.end, arrival);
      const count = cut.type === 'slide' ? 3 : 4;
      const frame = Math.min(count - 1, Math.floor((t - cut.start) / (cut.end - cut.start) * count)) - count;
      PaperCollage.step(Math.floor(t * 12));
      PaperCollage.transition(g, cut.type, frame, from, to, cut.tilt);
    },
    overlay: (g,t) => overlay(g,t,shotAt(t)),
  });
}

function childBridge() {
  const send = data => parent.postMessage({nativeArtwork: true, ...data}, '*');
  let queue = Promise.resolve(), lastTime = null, shown = 0, scheduled = false;
  function seek(time) {
    lastTime = time;
    if (scheduled) return;
    scheduled = true;
    queue = queue.then(async () => {
      while (lastTime !== null) {
        const next = lastTime;
        lastTime = null;
        await window.drawAt(next, false);
        shown = next;
      }
    }).catch(error => send({type: 'error', error: String(error.message || error)})).finally(() => { scheduled = false; });
  }
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.nativeCommand !== true) return;
    const {id, t, format} = event.data;
    if (!Number.isFinite(t)) return;
    if (!id) {
      seek(t);
      return;
    }
    queue = queue.then(async () => send({id, value: await window.renderAt(t, {format})}))
      .catch(error => send({id, error: String(error.message || error)}));
  });
  window.sceneReady.then(async () => {
    await window.drawAt(0, false);
    send({type: 'ready'});
  }).catch(error => send({type: 'error', error: String(error.message || error)}));
  addEventListener('resize', () => seek(lastTime ?? shown));
}

function outerRuntime() {
  const viewer = document.querySelector('iframe');
  const frames = new Map();
  let serial = 0, accepted = false, pendingTime = null;
  let ready, fail;
  window.sceneReady = new Promise((resolve, reject) => { ready = resolve; fail = reject; });
  const timer = setTimeout(() => fail(Error('原生场景初始化超时')), 24000);
  window.sceneReady.catch(() => {});
  const seek = t => viewer.contentWindow.postMessage({nativeCommand: true, t}, '*');
  addEventListener('message', ({source, data}) => {
    if (source === viewer.contentWindow && data?.nativeArtwork === true) {
      if (data.type === 'ready') {
        clearTimeout(timer);
        accepted = true;
        ready(true);
        if (pendingTime !== null) seek(pendingTime);
        if (parent !== window) parent.postMessage({framebeatNative: 'ready'}, '*');
      }
      if (data.type === 'error') {
        clearTimeout(timer);
        fail(Error(data.error));
        if (parent !== window) parent.postMessage({framebeatNative: 'error'}, '*');
      }
      const task = frames.get(data.id);
      if (task) {
        frames.delete(data.id);
        if (data.error) task.reject(Error(data.error));
        else task.resolve(data.value);
      }
    } else if (source === parent && data?.framebeatSeek === true && Number.isFinite(data.time)) {
      pendingTime = data.time;
      if (accepted) seek(pendingTime);
    }
  });
  window.renderAt = async (t, {format} = {}) => {
    await window.sceneReady;
    return new Promise((resolve, reject) => {
      const id = ++serial;
      const timeout = setTimeout(() => { frames.delete(id); reject(Error('绘制帧超时')); }, 12000);
      frames.set(id, {
        resolve: data => { clearTimeout(timeout); resolve(data); },
        reject: error => { clearTimeout(timeout); reject(error); },
      });
      viewer.contentWindow.postMessage({nativeCommand: true, id, t, format}, '*');
    });
  };
  viewer.srcdoc = window.NATIVE_CHILD;
}

export async function nativePage(project, directory, sourceOverride, {verifyCast = false, rawLighting = false} = {}) {
  const [runtime, woodblock, collage, source] = await Promise.all([
    kit, project.styleId === 'ukiyoe' ? print : '', project.styleId === 'collage' ? collageRuntime : '',
    sourceOverride ?? loadArtwork(directory, project.native),
  ]);
  const officialCollage = Boolean(collage && /\bPaperCollage\b/.test(source));
  const transitions = officialCollage ? (project.paperTransitions || []).flatMap(item => {
    const end = project.scenes[item.shot]?.from / 24, from = project.scenes[item.shot - 1]?.from / 24;
    if (!['slide', 'tear', 'page'].includes(item.type) || !Number.isFinite(item.start) || !(item.start > from && item.start < end)) return [];
    const tilt = Number.isFinite(item.tilt) ? Math.max(.2, Math.min(2, item.tilt)) : undefined;
    return [{type:item.type, start:item.start, end, tilt}];
  }) : [];
  const story = selectedStory(project.storyDirection);
  const figures = figureStyles.has(project.styleId) && story?.cast.length
    ? '(' + storyFiguresRuntime.toString() + ')(' + literal(project.styleId) + ', STORY.cast);' : '';
  const pixelCast = project.styleId === 'pixel' && story?.cast.length && /\bPixelCast\b/.test(source)
    ? '(' + pixelCastRuntime.toString() + ')(STORY.cast);' : '';
  const pixelStage = project.styleId === 'pixel' ? '(' + pixelStageRuntime.toString() + ')();' : '';
  const meta = {width: project.format.width, height: project.format.height, frames: project.frames, scenes: project.scenes,
    story,
    character: project.character, song: project.song, lyrics: project.showLyrics === false || (project.previewOnly && !project.audio) ? [] : project.lyrics,
    authoredLyrics: project.showLyrics === undefined, officialCollage, transitions, sceneLight: rawLighting ? [] : project.lightGrade || [],
    alignedLyrics: Boolean(project.hasSrt || project.timedLyrics?.length)};
  const boot = `window.FRAMEBEAT_EMBED = true;
const {width: W, height: H, frames, scenes: SCENES, character: CHARACTER, story: STORY, song: SONG, lyrics: LYRICS, authoredLyrics: USE_AUTHORED_LYRICS, officialCollage: USE_PAPER_COLLAGE, transitions: PAPER_TRANSITIONS, sceneLight: SCENE_LIGHT, alignedLyrics} = ${literal(meta)};
const FPS = 24, DURATION = frames / FPS;
const VERIFY_CAST = ${Boolean(verifyCast && (pixelCast || figures))};
window.SONG = SONG;
window.LYRICS = LYRICS;
window.FRAMEBEAT_LYRIC_TIMING = alignedLyrics ? {tail: 0, gap: 0, lead: 0, pop: .08} : undefined;
window.addEventListener('error', e => parent.postMessage({nativeArtwork:true,type:'error',error:String(e.message)},'*'));
window.addEventListener('unhandledrejection', e => parent.postMessage({nativeArtwork:true,type:'error',error:String(e.reason)},'*'));
`;
  const child = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; form-action \'none\'; base-uri \'none\'"><style>html,body{margin:0;background:#000;overflow:hidden}</style><body>'
    + [boot, runtime, woodblock, collage, '(' + figureMotionRuntime.toString() + ')();', figures, pixelCast, pixelStage,
      source, '(' + childRuntime.toString() + ')();', '(' + childBridge.toString() + ')();'].map(script).join('');
  const info = `window.NATIVE_CHILD=${literal(child)};
window.MV=${literal({W: meta.width, H: meta.height, duration: meta.frames / 24})};
window.SONG=${literal(meta.song)};
window.PLAN=${literal(meta.scenes.slice(1).map(shot => { const end = shot.from / 24; return [transitions.find(item => item.end === end)?.start ?? Math.max(0, end - .48), end]; }))};`;
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>动画预览</title><style>html,body{margin:0;background:#000;overflow:hidden}iframe{display:block;border:0;width:100vw;height:100vh}</style><body><iframe sandbox="allow-scripts" title="动画画面"></iframe>'
    + script(info + '\n(' + outerRuntime.toString() + ')();') + '</body></html>';
}
