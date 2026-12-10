export const pixelCastContract = `
像素人物由 PixelCast.draw(g,id,{x,y,scale,facing,view,expression,action,u,toX}) 绘制。id 是 STORY.cast 的 lead 或 partner，g 是 320×180 左右的像素画布，x,y 是脚底在场景里的位置，scale=1 时身高约 75 格，facing 用 1 向右、-1 向左。view 可选 front、three-quarter、profile。圆脸、短鼻和带高光的侧视眼交代走路方向，需要读清表情时可切到同一角色的三分之四近景。expression 可选 calm、smile、worry、listen。action 可选 idle、walk、look、wave、reach、crouch，u 为 0–1。walk 从 x 走到 toX，x 和 toX 在整段动作中保持固定。crouch 保持脚底在指定 y，上身下沉、手前探，适合俯看低处物件。不用旋转整张精灵代替俯身动作。拿道具时传 grip:true，袖口与手仍共用一个腕点。
有 shot.visual.onScreen 的镜头实际画出其中的人。人物近景也用同一套精灵，可把脚放到画面下沿以外，保留必要的肩、领口和发根。每个角色在一个绘制步骤里合成，不独立移动头发、脸、肢体或衣服。PixelCast.measure(id,opts).hand 和 PixelCast.draw(g,id,opts).hand 返回同一接触点。可用 const [hx,hy]=point，也可用 point.x、point.y，据此绘制接到手上的道具。动作靠姿势、视线、停顿和道具接触交代。不要在人物上叠画自行制作的手或脸。画面整体要限色时先加入 PixelCast.palette()。
`;

// Hair, face, collar and hands share one integer-grid surface and one final transform.
export function pixelCastRuntime(cast) {
  const people = new Map(cast.map(actor => [actor.id, actor]));
  const marks = new Map();
  let auditing = false;
  const layer = document.createElement('canvas');
  layer.width = 52;
  layer.height = 47;
  const p = layer.getContext('2d', {willReadFrequently: true});
  const feetY = 43;
  const ink = '#25243D', shadow = '#454766', pants = '#677685';
  const cream = '#FFF2D5', boot = '#4D384D', specular = '#FFF9E7';
  const skins = {
    light: ['#FFE2BD', '#E9AA89', '#F39D92'],
    warm: ['#F1BD8F', '#C88368', '#E7907D'],
    deep: ['#CB8E67', '#9F5F55', '#DB826F'],
  };
  const hairs = {
    bob: ['#34263A', '#523346', '#855058'],
    waves: ['#5B3546', '#804C56', '#AC6869'],
    cap: ['#422C3D', '#624150', '#976463'],
    swept: ['#2C304A', '#424961', '#687387'],
    long: ['#332C48', '#4D3B5B', '#73516C'],
  };
  const mix = (hex, other, amount) => '#' + [1, 3, 5].map(i => {
    const from = parseInt(hex.slice(i, i + 2), 16), to = parseInt(other.slice(i, i + 2), 16);
    return Math.round(from + (to - from) * amount).toString(16).padStart(2, '0');
  }).join('');
  function outfit(actor) {
    const base = actor.coat || '#648DA3', accent = actor.accent || '#E98C63';
    const coat = mix(base, '#FFD8A1', .13);
    return [coat, mix(coat, ink, .29), mix(coat, cream, .35), accent];
  }
  function palette() {
    return [...new Set([ink, shadow, pants, cream, boot, specular, ...Object.values(skins).flat(),
      ...Object.values(hairs).flat(), ...cast.flatMap(outfit)])];
  }

  function box(x, y, w, h, color) {
    p.fillStyle = color;
    p.fillRect(x, y, w, h);
  }
  function shape(points, color) {
    p.fillStyle = color;
    const top = Math.min(...points.map(point => point[1])), bottom = Math.max(...points.map(point => point[1]));
    for (let y = top; y < bottom; y++) {
      const row = y + .5, edges = [];
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
        if ((ay <= row) !== (by <= row)) edges.push(ax + (bx - ax) * (row - ay) / (by - ay));
      }
      edges.sort((a, b) => a - b);
      for (let i = 0; i + 1 < edges.length; i += 2) {
        const left = Math.ceil(edges[i] - .5), right = Math.ceil(edges[i + 1] - .5);
        p.fillRect(left, y, right - left, 1);
      }
    }
  }

  function footStep(index, progress, steps, length) {
    const turn = progress * (steps + 1);
    const last = Math.min(steps, Math.floor(turn));
    const swing = last % 2 === index;
    const previous = swing ? last - 2 : last - 1;
    const anchor = step => step < 0 ? 0 : Math.min(steps, step + 1) * length;
    const q = swing ? Math.max(0, Math.min(1, turn - last)) : 0;
    const ease = q * q * (3 - 2 * q);
    return [anchor(previous) + (swing ? (anchor(last) - anchor(previous)) * ease : 0),
      Math.round(2 * Math.sin(Math.PI * q))];
  }

  function pose(id, {x = 0, y = 0, scale = 1, facing = 1, view = 'three-quarter', expression = 'calm',
    action = 'idle', u = 0, toX = x, grip = false} = {}) {
    const actor = people.get(id);
    if (!actor) throw Error('像素角色未定义 ' + id);
    const t = Math.max(0, Math.min(1, u));
    const units = Math.max(.16, scale * 1.86);
    const distance = action === 'walk' ? toX - x : 0;
    const dir = distance ? Math.sign(distance) : facing < 0 || facing === 'left' ? -1 : 1;
    const travel = Math.abs(distance) / units;
    const steps = Math.max(1, Math.ceil(travel / 8));
    const advance = distance ? travel * t : 0;
    const legs = [0, 1].map(index => {
      const [foot, lift] = distance ? footStep(index, t, steps, travel / steps) : [0, 0];
      return {offset: Math.round(foot - advance), lift};
    });
    const cue = Math.sin(Math.PI * t), pulse = Math.sin(Math.PI * 4 * t);
    const crouch = action === 'crouch' ? Math.round(4 * cue) : 0;
    const lean = Math.round(crouch / 2);
    const bob = crouch - Number(legs.some(leg => leg.lift));
    const forward = action === 'reach' || crouch ? Math.round(7 * cue) : action === 'wave' ? Math.round((3 + pulse * 2) * cue) :
      distance ? -Math.round(legs[1].offset * .38) : 0;
    const raise = action === 'wave' ? Math.round(12 * cue) : action === 'reach' ? Math.round(5 * cue) : 0;
    const hand = [35 + forward + lean, 36 + bob - raise];
    const front = view === 'front', profile = view === 'profile';
    const width = Math.max(1, Math.round(layer.width * units)), height = Math.max(1, Math.round(layer.height * units));
    const left = Math.round(x + distance * t - width / 2), top = Math.round(y - feetY * height / layer.height);
    const at = (px, py) => [left + (dir > 0 ? px : layer.width - px) * width / layer.width, top + py * height / layer.height];
    return {actor, t, action, expression, legs, bob, lean, crouch, front, profile, hand, grip, dir, width, height, left, top, at};
  }

  function handPoint({at, hand}) {
    const point = at(hand[0] + .5, hand[1] + .5);
    return {hand: Object.assign(point, {x: point[0], y: point[1]})};
  }

  function measure(id, options) {
    return handPoint(pose(id, options));
  }

  function arm(shoulder, wrist, outer, inner, cuff, skin, grip = false) {
    const [x, y] = shoulder, [wx, wy] = wrist;
    const elbow = [Math.round((x + wx) * .5 - 1), Math.round((y + wy) * .5 + 2)];
    const ribbon = (r, color) => shape([[x - r, y - 1], [x + r, y - 2],
      [elbow[0] + r, elbow[1] - 1], [wx + r, wy - 2], [wx + r, wy + 2],
      [elbow[0] - r, elbow[1] + 2], [x - r, y + 2]], color);
    ribbon(3, outer);
    ribbon(2, inner);
    box(wx - 2, wy - 3, 4, 4, cuff);
    shape([[wx - 2, wy - 1], [wx + 2, wy - 1], [wx + 3, wy + 1], [wx + 1, wy + 3], [wx - 2, wy + 2]], skin);
    if (grip) box(wx, wy + 2, 2, 1, cuff);
  }

  function drawProfile({look, expression, gaze, blink, hair, hairMid, hairLight, skin, skinShade, blush, accent}) {
    shape([[19, 10], [24, 6], [31, 6], [35, 8], [37, 12], [37, 16],
      [38, 18], [38, 19], [37, 20], [37, 22], [35, 24], [32, 25], [26, 25],
      [22, 23], [19, 20]], skinShade);
    shape([[20, 11], [25, 8], [32, 8], [35, 11], [36, 16],
      [36, 18], [37, 18], [37, 19], [36, 20], [36, 22], [34, 23],
      [32, 24], [26, 24], [22, 22], [20, 19]], skin);

    shape([[14, 12], [16, 8], [19, 6], [23, 4], [32, 4], [36, 6], [38, 9],
      [38, 13], [36, 14], [34, 13], [32, 12], [30, 14], [28, 14], [26, 16],
      [23, 16], [21, 19], [21, 22], [19, 24], [16, 23], [14, 20]], hair);
    shape([[16, 12], [18, 9], [22, 6], [28, 5], [33, 6], [34, 7], [27, 7],
      [24, 8], [21, 10], [19, 12]], hairMid);
    box(22, 8, 4, 1, hairLight);

    box(23, 17, 2, 3, skinShade);
    box(24, 17, 2, 2, skin);
    box(26, 20, 4, 2, blush);
    box(25, 21, 1, 1, blush);
    box(31, expression === 'worry' ? 13 : 14, 3, 1, hairMid);
    if (blink) {
      box(30, 17, 1, 1, hair);
      box(31, 18, 3, 1, hair);
      box(34, 17, 1, 1, hair);
    } else {
      box(30, 15, 4, 5, specular);
      box(31, 15, 3, 1, hair);
      box(30 + gaze, 16, 3, 3, hair);
      box(31 + gaze, 19, 2, 1, hairMid);
      box(30 + gaze, 16, 1, 1, specular);
    }
    box(33, 22, 2, 1, hairMid);
    if (expression !== 'worry') box(35, 21, 1, 1, hairMid);

    if (look === 'cap') {
      shape([[15, 9], [19, 5], [24, 3], [31, 3], [36, 6], [38, 9],
        [42, 10], [41, 12], [34, 12], [32, 10], [16, 11]], accent);
      box(23, 5, 7, 1, cream);
    } else if (look === 'swept') {
      shape([[22, 6], [25, 2], [27, 2], [26, 6], [30, 5], [27, 8]], hairMid);
    } else {
      box(24, 12, 4, 1, accent);
      box(25, 11, 2, 1, cream);
    }
  }

  function draw(g, id, options) {
    const s = pose(id, options);
    const {actor, action, expression, front, profile, t, bob, lean, crouch, legs, hand, grip} = s;
    const [skin, skinShade, blush] = skins[actor.skin] || skins.light;
    const [hair, hairMid, hairLight] = hairs[actor.look] || hairs.swept;
    const [coat, coatShade, coatLight, accent] = outfit(actor);
    const long = actor.look === 'long', isBob = actor.look === 'bob', waves = actor.look === 'waves';

    p.clearRect(0, 0, layer.width, layer.height);
    for (const [index, {offset, lift}] of legs.entries()) {
      const hip = (index ? 28 : 22) + (profile && !index ? 2 : 0);
      const toe = hip + offset, ground = feetY - lift;
      shape([[hip - 3 + lean, 33 + bob], [hip + 3 + lean, 33 + bob], [toe + 3 + crouch, ground - 4],
        [toe + 3, ground - 2], [toe - 3, ground - 2]], index ? pants : shadow);
      shape([[toe - 3, ground - 4], [toe + 1, ground - 4], [toe + 5, ground - 2],
        [toe + 5, ground], [toe - 4, ground], [toe - 4, ground - 2]], boot);
      box(toe - 1, ground - 2, 4, 1, index ? cream : coatLight);
    }

    p.save();
    p.translate(lean, bob);
    if (long || isBob || waves) {
      const end = long ? 33 : isBob ? 26 : 24;
      if (profile) {
        shape([[16, 11], [21, 8], [28, 10], [26, 16], [24, 21], [25, end - 3],
          [22, end], [16, end], [13, end - 3], [15, end - 8]], hair);
        shape([[16, 17], [18, 15], [19, end - 6], [17, end - 2], [15, end - 3]], hairMid);
      } else {
        shape([[14, 10], [19, 5], [33, 6], [38, 13], [38, 19], [39, end - 4], [37, end],
          [31, end], [27, end - 3], [21, end], [14, end - 1], [12, end - 4], [14, 18]], hair);
        shape([[15, 13], [18, 12], [18, end - 6], [16, end - 2], [14, end - 3]], hairMid);
      }
    }
    arm([19, 27], [16 + Math.round(legs[1].offset * .26), 34], ink, coatShade, coatLight, skinShade);
    shape([[20, 24], [30, 24], [34, 26], [36, 34], [34, 37], [18, 37], [16, 35], [17, 29]], ink);
    shape([[20, 25], [30, 25], [33, 27], [34, 34], [32, 36], [19, 36], [18, 34]], coat);
    shape([[30, 26], [33, 27], [34, 34], [32, 36], [26, 36], [30, 33]], coatShade);
    box(20, 29, 2, 4, coatLight);
    box(front ? 25 : 27, 29, 1, 6, coatShade);
    box(front ? 26 : 28, 30, 1, 1, cream);
    box(front ? 26 : 28, 33, 1, 1, cream);

    box(23, 21, 8, 6, ink);
    box(24, 21, 6, 6, skinShade);
    shape([[21, 25], [24, 24], [27, 26], [30, 24], [33, 26], [30, 28], [26, 28]], accent);
    arm([32, 27], [hand[0] - lean, hand[1] - bob], ink, coat, coatLight, skin, grip);

    const gaze = action === 'look' && t < .38 ? 1 : front ? 1 : 2;
    const blink = expression === 'listen'
      ? (profile ? t > .49 && t < .57 : t > .42 && t < .66) : t > .79 && t < .87;
    if (profile) {
      drawProfile({look: actor.look, expression, gaze, blink, hair, hairMid, hairLight, skin, skinShade, blush, accent});
    } else {
      const right = 37, left = front ? 14 : 15;
      shape([[left, 11], [17, 8], [21, 5], [31, 5], [35, 7], [right - 1, 10],
        [right, 18], [right, 20], [35, 22], [32, 25], [21, 25], [17, 23], [left, 20]], ink);
      shape([[left + 2, 12], [21, 8], [32, 8], [35, 11], [right - 1, 18],
        [right - 1, 20], [34, 22], [31, 24], [22, 24], [18, 22], [left + 1, 19]], skin);
      shape([[left + 1, 18], [left + 3, 19], [22, 22], [31, 23], [35, 21],
        [34, 23], [31, 24], [22, 24], [18, 22]], skinShade);

      if (front) {
        shape([[14, 10], [18, 6], [22, 4], [31, 4], [36, 7], [38, 11], [37, 16],
          [33, 13], [30, 15], [27, 12], [24, 15], [20, 13], [17, 17], [15, 16]], hair);
      } else {
        shape([[14, 12], [16, 8], [22, 5], [26, 4], [32, 5], [37, 8], [38, 12],
          [34, 14], [30, 12], [28, 10], [25, 13], [20, 15], [18, 19], [15, 17]], hair);
      }
      shape([[17, 10], [21, 7], [28, 5], [33, 7], [29, 8], [23, 8], [20, 11]], hairMid);
      box(21, 8, 4, 1, hairLight);
      if (long || isBob || waves) {
        shape([[16, 12], [20, 12], [18, 17], [18, 21], [17, long ? 29 : 24], [15, long ? 29 : 24], [14, 21]], hair);
        box(16, 16, 1, waves ? 3 : 5, hairMid);
        box(17, 13, 3, 1, accent);
        box(18, 12, 2, 1, cream);
      } else if (actor.look === 'cap') {
        shape([[14, 9], [18, 5], [23, 3], [31, 3], [36, 6], [38, 10], [41, 11],
          [40, 13], [33, 13], [30, 11], [16, 12]], accent);
        box(22, 5, 8, 1, cream);
      } else {
        shape([[22, 6], [25, 2], [27, 2], [26, 6], [30, 5], [27, 8]], hairMid);
      }

      function eye(x, gaze) {
        if (blink) {box(x, 18, 4, 1, hair); return;}
        box(x, 16, 4, 4, specular);
        box(x + gaze, 16, 2, 4, ink);
        box(x + gaze, 16, 1, 1, specular);
        box(x, expression === 'worry' ? 14 : 15, 3, 1, hairMid);
      }
      eye(front ? 20 : 22, gaze);
      eye(front ? 30 : 31, gaze);
      box(front ? 18 : 20, 20, 3, 1, blush);
      box(34, 20, 2, 1, blush);
      const mouth = front ? 26 : 28;
      box(mouth, expression === 'worry' ? 21 : 22, 2, 1, hairMid);
      if (expression === 'smile') box(mouth + 2, 21, 1, 1, hairMid);
    }
    p.restore();

    g.save();
    g.translate(s.left + (s.dir < 0 ? s.width : 0), s.top);
    g.scale(s.dir, 1);
    g.imageSmoothingEnabled = false;
    g.drawImage(layer, 0, 0, s.width, s.height);
    if (auditing) {
      const transform = g.getTransform();
      const samples = [[26 + lean, 20 + bob], [25 + lean, 10 + bob], [23 + lean, 31 + bob], [31 + lean, 30 + bob]].flatMap(([x, y]) => {
        const point = transform.transformPoint({x: (x + .5) * s.width / layer.width, y: (y + .5) * s.height / layer.height});
        const px = Math.floor(point.x), py = Math.floor(point.y);
        if (px < 0 || py < 0 || px >= g.canvas.width || py >= g.canvas.height) return [];
        return [{px, py, color: p.getImageData(x, y, 1, 1).data}];
      });
      const matches = ({px, py, color}) => {
        if (!color[3]) return false;
        const actual = g.getImageData(px, py, 1, 1).data;
        return actual[3] && color.slice(0, 3).every((channel, i) => Math.abs(channel - actual[i]) < 18);
      };
      if (!marks.has(id)) marks.set(id, []);
      if (samples.some(matches)) marks.get(id).push({g, matches, samples});
    }
    g.restore();
    return handPoint(s);
  }

  function saw(id, output) {
    return Boolean(marks.get(id)?.some(({g, matches, samples}) => g !== output || samples.some(matches)));
  }

  window.PixelCast = {draw, measure, palette, beginFrame: () => {marks.clear(); auditing = true;}, saw};
}
