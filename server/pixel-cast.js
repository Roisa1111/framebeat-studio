export const pixelCastContract = `
像素人物由 PixelCast.draw(g,id,{x,y,scale,facing,view,expression,action,u,toX}) 绘制。id 是 STORY.cast 的 lead 或 partner，g 是 320×180 左右的像素画布，x,y 是脚底在场景里的位置，scale=1 时身高约 75 格，facing 用 1 向右、-1 向左。view 可选 front、three-quarter、profile。圆脸、短鼻和带高光的侧视眼交代走路方向，需要读清表情时可切到同一角色的三分之四近景。expression 可选 calm、smile、worry、listen。action 可选 idle、walk、look、wave、turn、crouch、reach、pickup、hold、release，u 为动作线性进度 0–1。walk 始终传固定起点 x,y 与终点 toX,toY，u 随时间向前走。工具用像素游戏式的直腿短步、轻微抬脚和稳定上身表现走路。走路途中不另画腿，也不叠加跳跃或额外身体晃动。crouch 固定鞋底，用髋、肩、头和手的相对变化来俯身。贯穿一个俯身镜头保持 action=crouch，从 u=.10 到 .53 做预备和下沉，.53 到 .72 保持姿势可微调 target，.72 后收势。避免在发力或接触时临时切换到另一个 action，导致姿势跳变。禁止用 canvas.rotate 或矩阵斜切转动整个人物。reach/pickup/hold/release 可传原始画布坐标 target:[x,y]，先接触再拿起道具；拿着走传 carrying:true。
有 shot.visual.onScreen 的镜头实际画出其中的人。人物近景也用同一套精灵，可把脚放到画面下沿以外，保留必要的肩、领口和发根。每个角色在一个绘制步骤里合成，不独立移动头发、脸、肢体或衣服。PixelCast.measure(id,opts).hand 和 PixelCast.draw(g,id,opts).hand 返回同一接触点。可用 const [hx,hy]=point，也可用 point.x、point.y。用 attached 决定道具何时随手走，feet[].planted/point 检查落脚点。明确安排动作开始、接触、停顿和收尾。动作靠姿势、视线、停顿和道具接触交代。不要在人物上叠画自行制作的手或脸。画面整体要限色时先加入 PixelCast.palette()。
`;

// Hair, face, collar and hands share one integer-grid surface and one final transform.
export function pixelCastRuntime(cast) {
  const people = new Map(cast.map(actor => [actor.id, actor]));
  const marks = new Map();
  let auditing = false;
  const layer = document.createElement('canvas');
  layer.width = 56;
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

  const {groundedWalk, ease, chain, actor: auditActor} = window.FigureMotion;
  const blend = (a, b, t) => a + (b - a) * t;
  const between = (a, b, t) => [blend(a[0], b[0], t), blend(a[1], b[1], t)];

  function pose(id, {x = 0, y = 0, scale = 1, facing = 1, view = 'three-quarter', expression = 'calm',
    action = 'idle', u = 0, toX = x, toY = y, grip = false, target, carrying = false} = {}) {
    const actor = people.get(id);
    if (!actor) throw Error('像素角色未定义 ' + id);
    const t = Math.max(0, Math.min(1, u));
    const units = Math.max(.16, scale * 1.86);
    const walking = action === 'walk';
    const distance = walking ? toX - x : 0;
    const turning = action === 'turn' ? ease((t - .12) / .73) : 0;
    const side = facing < 0 || facing === 'left' ? -1 : 1;
    const dir = distance ? Math.sign(distance) : turning > .5 ? -side : side;
    const front = view === 'front' || action === 'turn' && turning > .25 && turning < .75;
    const profile = view === 'profile' && !front;
    const walk = groundedWalk(Math.abs(distance) / units, (toY - y) / units, t, profile ? [-3, 3] : [-4, 4], 8, 1.5);
    const width = Math.max(1, Math.round(layer.width * units)), height = Math.max(1, Math.round(layer.height * units));
    const ux = width / layer.width, uy = height / layer.height;
    const left = Math.round(x + dir * walk.advance * units - 26 * ux);
    const top = Math.round(y + walk.height * units - feetY * uy);
    const at = (px, py) => [left + (dir > 0 ? px : layer.width - px) * ux, top + py * uy];
    const local = ([px, py]) => [dir > 0 ? (px - left) / ux : layer.width - (px - left) / ux, (py - top) / uy];

    const pointed = Array.isArray(target) && target.length === 2 && target.every(Number.isFinite);
    const point = pointed ? local(target) : [43, 34];
    const cue = Math.sin(Math.PI * t);
    const approach = ease((t - .10) / .43), depart = ease((t - .72) / .28);
    const reaching = ['reach', 'pickup', 'hold', 'release'].includes(action);
    const low = action === 'pickup' || reaching && pointed && point[1] > 35;
    const effort = action === 'crouch' || low ? (action === 'hold' ? 1 : approach * (1 - depart)) : 0;
    const lean = -Math.round(effort * 2);
    const shoulderX = Math.round(effort * (low ? 6 : 4));
    const shoulderY = Math.round(effort * 2);
    const hemLift = Math.round(effort * 2.5);
    const headX = shoulderX + Math.round(effort * 2);
    const headY = shoulderY + Math.round(effort * 2);
    const feet = walk.feet.map(({x, y, lift}) => ({
      x: 26 + Math.round(x),
      y: feetY + Math.round(y),
      lift,
    }));
    const hip = 31;
    const bob = walking ? 0 : Math.round(Math.max(effort * 4, ...feet.map((foot, i) => {
      const dx = foot.x - (26 + lean + (i ? 3 : -3));
      return foot.y - 3 - hip - Math.sqrt(Math.max(0, 10.5 ** 2 - dx ** 2));
    })));
    const baseArm = [32 + shoulderX + lean, 27 + shoulderY + bob];
    const free = [35 + lean - Math.round(1.5 * walk.swing), 36 + bob];
    const carry = [37 + lean, 33 + shoulderY + bob];
    let tip = carrying ? carry : free;
    if (action === 'wave') tip = [37 + lean + 2 * Math.sin(t * 4 * Math.PI) * cue, 36 + bob - 12 * cue];
    if (action === 'reach') tip = between(free, point, pointed ? approach * (1 - depart) : cue);
    if (action === 'crouch') tip = between(free, pointed ? point : [43, 40], approach * (1 - depart));
    if (action === 'pickup') tip = t < .53 ? between(free, point, approach) : between(point, carry, depart);
    if (action === 'hold') tip = pointed ? point : carry;
    if (action === 'release') tip = t < .53 ? between(carry, point, approach) : between(point, free, depart);
    const nearArm = chain(baseArm, tip, 6.8, 7.1, 1);
    const farArm = chain([19 + shoulderX + lean, 27 + shoulderY + bob],
      [16 + lean + 1.5 * walk.swing, 34 + bob], 5.5, 5.1, -1);
    const hand = nearArm.end.map(Math.round);
    const contactArm = low ? [36, 33] : [32, 27];
    const reachable = Math.hypot(point[0] - contactArm[0], point[1] - contactArm[1]) < 13.8;
    const attached = action === 'pickup' ? reachable && t >= .53 :
      action === 'release' ? !reachable || t < .53 : carrying || grip || action === 'hold';
    return {actor, t, action, walking, expression, feet, bob, lean, shoulderX, shoulderY, headX, headY, hemLift,
      nearArm, farArm, hand, attached, front, profile, dir, width, height, left, top, at};
  }

  function attachments({at, hand, feet, attached}) {
    const point = at(hand[0] + .5, hand[1] + .5);
    return {hand: Object.assign(point, {x: point[0], y: point[1]}),
      feet: feet.map(foot => ({point: at(foot.x, foot.y), planted: foot.lift < .04})), attached};
  }

  function measure(id, options) {
    return attachments(pose(id, options));
  }

  function ribbon({root, joint, end}, radii, color) {
    const points = [root, joint, end];
    function edge(i, side) {
      const [x, y] = points[i], [a, b] = points[Math.max(0, i - 1)], [c, d] = points[Math.min(2, i + 1)];
      const length = Math.hypot(c - a, d - b) || 1;
      return [Math.round(x - (d - b) / length * radii[i] * side), Math.round(y + (c - a) / length * radii[i] * side)];
    }
    shape([...points.map((_, i) => edge(i, 1)), ...points.map((_, i) => edge(2 - i, -1))], color);
  }

  function arm(part, outer, inner, cuff, skin, grip = false) {
    ribbon(part, [3.5, 3, 2.4], outer);
    ribbon(part, [2.5, 2, 1.6], inner);
    const [wx, wy] = part.end.map(Math.round);
    box(wx - 2, wy - 2, 4, 3, cuff);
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
    const {actor, action, walking, expression, front, profile, t, bob, lean, shoulderX, shoulderY,
      headX, headY, hemLift, feet, nearArm, farArm, attached} = s;
    const [skin, skinShade, blush] = skins[actor.skin] || skins.light;
    const [hair, hairMid, hairLight] = hairs[actor.look] || hairs.swept;
    const [coat, coatShade, coatLight, accent] = outfit(actor);
    const long = actor.look === 'long', isBob = actor.look === 'bob', waves = actor.look === 'waves';

    p.clearRect(0, 0, layer.width, layer.height);
    auditActor(g, id, s.at(26 + lean + headX, 20 + bob + headY), 16 * s.height / layer.height);
    for (const [index, {x: toe, y: ground}] of feet.entries()) {
      const fabric = index ? pants : shadow;
      if (walking) {
        const top = Math.max(20, Math.min(32, toe - 3));
        shape([[top, 32], [top + 6, 32], [toe + 3, ground - 2], [toe - 3, ground - 2]], fabric);
      } else {
        const hip = [(index ? 29 : 23) + lean, 31 + bob];
        const leg = chain(hip, [toe, ground - 3], 5.8, 5.4, -1);
        ribbon(leg, [3.2, 2.8, 2.5], fabric);
      }
      shape([[toe - 3, ground - 4], [toe + 1, ground - 4], [toe + 5, ground - 2],
        [toe + 5, ground], [toe - 4, ground], [toe - 4, ground - 2]], boot);
      box(toe - 1, ground - 2, 4, 1, index ? cream : coatLight);
    }

    p.save();
    p.translate(lean + headX, bob + headY);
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
    p.restore();
    arm(farArm, ink, coatShade, coatLight, skinShade);
    p.save();
    p.translate(lean, bob);
    const shoulder = (x, y) => [x + shoulderX, y + shoulderY];
    const hem = (x, y) => [x, y - hemLift];
    shape([shoulder(20, 24), shoulder(30, 24), shoulder(34, 26), hem(36, 35), hem(34, 37),
      hem(18, 37), hem(16, 35), shoulder(17, 29)], ink);
    shape([shoulder(20, 25), shoulder(30, 25), shoulder(33, 27), hem(34, 34), hem(32, 36),
      hem(19, 36), hem(18, 34)], coat);
    shape([shoulder(30, 26), shoulder(33, 27), hem(34, 34), hem(32, 36), hem(26, 36), hem(30, 33)], coatShade);
    box(20 + shoulderX, 29 + shoulderY, 2, 2, coatLight);
    shape([shoulder(27, 29), shoulder(28, 29), hem(28, 35), hem(27, 35)], coatShade);
    box(28 + Math.round(shoulderX * .55), 31, 1, 1, cream);

    shape([[23 + headX, 21 + headY], [31 + headX, 21 + headY],
      shoulder(31, 27), shoulder(23, 27)], ink);
    shape([[24 + headX, 22 + headY], [30 + headX, 22 + headY],
      shoulder(30, 27), shoulder(24, 27)], skinShade);
    shape([shoulder(21, 25), shoulder(24, 24), shoulder(27, 26),
      shoulder(30, 24), shoulder(33, 26), shoulder(30, 28), shoulder(26, 28)], accent);
    p.restore();
    arm(nearArm, ink, coat, coatLight, skin, attached);

    p.save();
    p.translate(lean + headX, bob + headY);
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
      const samples = [[26 + lean + headX, 20 + bob + headY], [25 + lean + headX, 10 + bob + headY], [23 + lean, 31 + bob], [31 + lean, 30 + bob]].flatMap(([x, y]) => {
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
    return attachments(s);
  }

  function saw(id, output) {
    return Boolean(marks.get(id)?.some(({g, matches, samples}) => g !== output || samples.some(matches)));
  }

  window.PixelCast = {draw, measure, palette, beginFrame: () => {marks.clear(); auditing = true;}, saw};
}
