import fs from 'node:fs/promises';
import path from 'node:path';

export const collageSource = 'examples/collage/scene.html';

export const collageRuntime = fs.readFile(path.resolve('vendor/music-mv', collageSource), 'utf8').then(example => {
  const start = example.indexOf('const D2R =');
  const end = example.indexOf('function softShadow', start);
  const transitionStart = example.indexOf('const POOL = []', end);
  const transitionEnd = example.indexOf('function drawFrame', transitionStart);
  if (start < 0 || end <= start || transitionStart < end || transitionEnd <= transitionStart) {
    throw Error('music-mv 原版拼贴工具未找到');
  }
  const transfers = example.slice(transitionStart, transitionEnd)
    .replace('958 + 46 *', 'W * 0.5 + 46 * (W / 1920) *')
    .replace(/\{ dx: (\d+), dy: (\d+), rot:/g, (_, x, y) =>
      '{ dx: ' + x + ' * W / 1920, dy: ' + y + ' * H / 1080, rot:');
  // The scene callbacks supply original project artwork to the upstream transfer routines.
  return `(() => {
    let STEP = 0;
    ${example.slice(start, end)}
    const rectP = (x,y,w,h) => [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
    ${transfers}
    function transition(g, type, frame, from, to, tilt=.5) {
      const a = {draw:from}, b = {draw:to};
      switch (type) {
        case 'slide':
          if (!EDGE) {
            EDGE = piece('card-edge', {pts:rectP(-10,-60,12,H+120),paper:'white',shadow:{a:0},edge:false});
            const cv = mk(108,H+120), c = cv.getContext('2d');
            c.filter = 'blur(9px)';c.fillStyle = 'rgba(34,24,20,.42)';
            c.fillRect(28,0,48,H+120);
            EDGE_SH = {cv,x:-51,y:-60,w:108,h:H+120,size:H};
          }
          return slideIn(g,frame,a,b);
        case 'tear':
          if (!TR.line) buildTear();
          return tearOpen(g,frame,a,b);
        case 'page':
          BACK ??= sheetFor('back',900,900,'flap').c;
          TURN.n = [-1 / Math.hypot(1,tilt),-tilt / Math.hypot(1,tilt)];
          TURN.D = (-40-TURN.c0[0])*TURN.n[0] + (-40-TURN.c0[1])*TURN.n[1];
          return pageTurn(g,frame,a,b);
        default:
          return to(g);
      }
    }
    function hold(t, beats, posesPerBeat=4) {
      if (beats.length < 2) {
        const frame = Math.floor(t * 12 + 1e-7);
        return {time:frame / 12, frame};
      }
      const i = beats.findLastIndex(beat => beat <= t + 1e-7);
      const start = beats[i] ?? 0;
      const end = beats[i+1] ?? start + (start - (beats[i-1] ?? start - .35));
      const count = Math.max(1, Math.round(posesPerBeat * Math.min(1,(end-start)/.23)));
      const spacing = (end-start) / count || 1/12;
      const position = Math.min(count-1,Math.max(0,Math.floor((t-start)/spacing+1e-6)));
      return {time:start+position*spacing, frame:Math.max(0,i+1)*posesPerBeat+position};
    }
    const textures = new Map();
    function texture(g, name) {
      let key = name;
      if (name.startsWith('#')) {
        key = 'project-' + name;
        PAPER[key] ??= {base:name, mot:.055, grain:.034};
      }
      if (!textures.has(key)) textures.set(key, sheetFor(key, 320, 320, 'surface').c);
      return g.createPattern(textures.get(key), 'repeat');
    }
    const strips = new Map();
    let tapes;
    function caption(g, cue, t) {
      const unit = Math.min(W, H);
      const chars = cue.chars;
      const size = Math.max(17, Math.min(unit * .056, W * .69 / Math.max(1, chars.length)));
      const advance = size * 1.02;
      const half = Math.min(W * .45, Math.max(unit * .135, chars.length * advance / 2 + unit * .043));
      const height = size * .87;
      const key = half.toFixed(1) + ':' + height.toFixed(1);
      if (!strips.has(key)) {
        strips.set(key, piece('subtitle-' + key, {pts:[[-half,-height],[half,-height*.96],[half,height],[-half,height*.92]],
          torn:[false,true,false,true],paper:'ruled',core:3,amp:4,shadow:{x:3,y:5,b:5,a:.36},
          draw(g){
            g.strokeStyle='rgba(72,130,162,.25)';g.lineWidth=1.2;g.beginPath();
            g.moveTo(-half,height*.52);g.lineTo(half,height*.52);g.stroke();
          }}));
      }
      tapes ??= [-1,1].map(side => piece('subtitle-tape-' + side, {pts:[[-27,-10],[26,-10],[26,10],[-27,10]],
        paper:'tape',torn:[false,true,false,true],core:0,alpha:.8,shadow:{x:1,y:2,b:2,a:.17}}));
      STEP = Math.floor(t * 12);
      g.save();g.translate(W * .5, H * .86);g.rotate(-.025);
      const pop = cue.age < .09 ? .96 + cue.age / .09 * .045 : 1;
      g.scale(pop,pop);put(g,strips.get(key));
      put(g,tapes[0],-half+12,-height*.78,-.52);
      put(g,tapes[1],half-12,height*.64,-.67);
      g.font='700 ' + size + 'px "LXGW WenKai","Kaiti SC","Songti SC","PingFang SC",serif';
      g.textAlign='center';g.textBaseline='middle';g.fillStyle='#26354b';
      chars.forEach((char,i)=>{
        if (char.timed && t < char.t0) return;
        if (!char.timed && char.u <= 0 && i > 0) return;
        g.save();g.translate((i - (chars.length-1)/2)*advance, Math.sin(i*4.9+cue.i)*size*.048);
        g.rotate(Math.sin(i*1.9+cue.i)*.055);g.fillText(char.ch,0,0);g.restore();
      });
      g.restore();
    }
    window.PaperCollage = {piece, put, texture, caption, transition, hold, step(index) { STEP = index; }};
  })();`;
});
