export const figureStyles = new Set(['collage', 'crayon']);

export const figureContract = `
这是本项目绘本角色工具，成片画布已加载 window.StoryFigures。STORY.cast 中的 id（lead、partner）确定人物轮廓、服色与肤色。所有出现的人物镜头必须通过 StoryFigures.draw(g,id,options) 绘制同一角色，直接传实际画布上下文。角色肤色和衣料由工具绘制，不改写角色的绘制方法或给肤色套滤镜。每个镜头按场景构图自己画背景、前景、道具和转场。
options={x,y,scale,facing,action,u,toX,target,expression,carrying}。x,y 是脚下落地点，scale=1 的人物约高 205；facing 取 1 或 -1；u 随时间从 0 到 1。expression 可用 smile、worry、surprise 或 calm。动作包括 idle、walk、turn、crouch、reach、pickup、release、hold，按歌词选适合的动作组合，不每镜循环。已经拿着物件走路时，将 carrying 设为 true。
walk 用固定起点 x 和终点 toX，朝行进方向呈三分之二侧身。u 传当段的线性进度，工具负责起步、左右换重心、鞋底着地和收步。慢走镜头用短路径，距离较远时选择中间切镜或远景。turn 从 facing 方向转向另一侧，末姿要与下个动作相接。crouch 下蹲时两脚保持原位。reach、pickup、hold、release 的 target=[x,y] 为画布同一坐标系里的接触点。步行靠近后再伸手，低处拾取用 pickup。draw 返回 {hand:[x,y], feet, attached, reached, facing}。握住时直接用 hand 定位道具的接触边。pickup 的 attached 在触碰后才变为 true，release 在松手的瞬间由 true 变为 false。接触位在 u 的 0.51–0.73 之间保持不动，为这一段留至少 0.2 秒，好读出接触再运动的次序。提前用 StoryFigures.pose(options) 确认 target 可达并错开手、脚和道具的轮廓。近镜用比例、侧脸、遮挡和眼神表现。
画风的纹理定格独立于动作插值。纸艺仍用 PaperCollage 画布景，转场可让本镜真实存在的纸层先掀起或撕开，经过遮挡后露出下一镜。蜡笔主体保留清楚的色块和干蜡笔，布景的湿水彩晕染可继承相邻镜头的亮色、水痕或形状。
`;

// Serialized into the same sandbox that serves playback and exports frames.
export function storyFiguresRuntime(style, cast) {
  const actors = new Map(cast.map(actor => [actor.id, actor]));
  const {chain, sleeve} = window.FigureMotion;
  const clamp = x => Math.max(0, Math.min(1, x));
  const blend = (a, b, t) => a + (b - a) * t;
  const ease = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
  const offset = (a, b, t) => [blend(a[0], b[0], t), blend(a[1], b[1], t)];
  const palette = {light: ['#F8D5AD', '#CE7862'], warm: ['#DCA676', '#A95F50'], deep: ['#A96D4F', '#85433C']};
  const ink = '#3E313B';
  const paper = style === 'collage';
  const actorLayers = new Map();
  const ankleY = -7, restHipY = -52, torsoLength = 66;
  const thigh = 23, shin = 23, legReach = thigh + shin - .5;
  const stance = [-11, 11];
  const walkPoses = [[0, 0], [.19, 1.65], [.48, 0], [.77, -1.15], [1, 0]];

  function travel(u) {
    const ramp = .12;
    if (u < ramp) return u * u / (2 * ramp * (1 - ramp));
    if (u > 1 - ramp) return 1 - travel(1 - u);
    return (u - ramp / 2) / (1 - ramp);
  }

  // Ground targets are independent of the pelvis, as in Spine's Spineboy example.
  function gait(x, y, target, scale, u, direction, near) {
    const distance = (target - x) / scale;
    const steps = Math.max(2, Math.ceil(Math.abs(distance) / 30));
    const progress = travel(u), time = steps * progress, step = distance / steps;
    const strength = Math.min(1, Math.abs(step) / 24) * ease(time / .64) * ease((steps - time) / .64);
    const phase = (time + .08) % 1; // Contact, weight down, passing and heel rise.
    const next = walkPoses.findIndex(([at]) => at >= phase && at > 0);
    const [from, low] = walkPoses[next - 1], [until, high] = walkPoses[next];
    const bob = blend(low, high, ease((phase - from) / (until - from))) * strength;
    const footRoll = [];
    const feet = stance.map((rest, leg) => {
      const first = leg === near ? 1 : 0;
      const last = steps - 1 - ((steps - 1 - first) % 2);
      const current = Math.min(last, Math.max(first, Math.floor((time - first) / 2) * 2 + first));
      const swing = clamp((time - current - .13) / .79);
      const landing = i => i >= steps - 2 ? distance + rest : (i + 1.32) * step + rest * .25;
      const start = current === first ? rest : landing(current - 2);
      const end = landing(current);
      const lift = Math.sin(Math.PI * swing) ** 2;
      footRoll[leg] = direction * lift * blend(.37, -.29, swing);
      // Lift clear before the foot travels, then put it down at the new anchor.
      const reach = ease((swing - .06) / .88);
      return [blend(start, end, reach) - distance * progress, ankleY - lift * Math.min(7.5, Math.abs(step) * .30)];
    });
    const armSwing = Math.cos(Math.PI * (time + .08)) * Math.min(7.6, Math.abs(step) * .32) * strength;
    return {x: blend(x, target, progress), y, bob, feet, footRoll, armSwing,
      view: ease(time / .70) * ease((steps - time) / .66)};
  }

  function solve({x = 0, y = 0, scale = 1, facing = 1, action = 'idle', u = 0, toX = x, target, carrying = false} = {}) {
    u = clamp(u);
    scale = Math.max(.01, scale);
    const walking = action === 'walk' && toX !== x;
    const direction = walking ? Math.sign(toX - x) : facing < 0 ? -1 : 1;
    const near = direction > 0 ? 1 : 0;
    const turn = action === 'turn' ? ease((u - .15) / .7) : 0;
    const gaze = direction * (1 - 2 * turn);
    const go = walking ? gait(x, y, toX, scale, u, direction, near) :
      {x, y, bob: 0, feet: stance.map(fx => [fx, ankleY]), footRoll: [0, 0], armSwing: 0, view: 0};
    const world = ([px, py]) => [go.x + px * scale, y + py * scale];
    const contact = Array.isArray(target) ? [(target[0] - go.x) / scale, (target[1] - y) / scale] : [direction * 55, -74];
    const reach = ['reach', 'pickup', 'hold', 'release'].includes(action);
    const low = action === 'pickup' || reach && contact[1] > -52;
    const contactPhase = .51;
    const approach = ease((u - .12) / (contactPhase - .12));
    const leave = ease((u - .73) / .27);
    const effort = action === 'hold' && low ? 1 : action === 'crouch' || low ? approach * (1 - leave) : 0;
    const crouchDepth = low ? 25 : 15;
    const torsoTilt = low ? 29 : 6;
    const hipSpacing = blend(11, 6, go.view);
    const strideLean = direction * go.view * 3.6;
    const hipShift = -direction * (low ? 7 : 3);
    let hipX = strideLean * .42 + hipShift * effort;
    const nominalY = restHipY + crouchDepth * effort + go.bob;
    if (walking) {
      let left = -Infinity, right = Infinity;
      go.feet.forEach(([fx, fy], leg) => {
        const center = fx - (leg ? hipSpacing : -hipSpacing);
        const reach = Math.sqrt(Math.max(0, legReach ** 2 - (fy - nominalY) ** 2));
        left = Math.max(left, center - reach); right = Math.min(right, center + reach);
      });
      const balanced = left <= right ? Math.max(left, Math.min(right, hipX)) : (left + right) / 2;
      hipX += Math.max(-5.5, Math.min(5.5, balanced - hipX)) * go.view;
    }
    const bodyY = Math.max(nominalY, ...go.feet.map(([fx, fy], leg) => {
      const dx = fx - hipX - (leg ? hipSpacing : -hipSpacing);
      return fy - Math.sqrt(Math.max(0, legReach ** 2 - dx ** 2));
    }));
    const hip = [hipX, bodyY];
    const shoulder = [hipX + direction * (low ? 26 : 12) * effort + strideLean, bodyY - torsoLength + torsoTilt * effort -
      Math.sin(u * Math.PI * 2) * (action === 'idle' ? 1.3 : 0)];
    const head = [shoulder[0] + gaze * (4 + 2 * go.view) + direction * effort * 6, shoulder[1] - 39 + 3 * effort];
    const legs = go.feet.map((end, index) => chain([hip[0] + (index ? hipSpacing : -hipSpacing), hip[1]], end, thigh, shin, -direction));
    const contactShoulder = low ? [direction * 47 + hipShift, restHipY + crouchDepth - torsoLength + torsoTilt + 4] : [direction * 21, -114];
    const contactDistance = Math.hypot(contact[0] - contactShoulder[0], contact[1] - contactShoulder[1]);
    const canPlace = contactDistance < 57 && contactDistance > 3;
    const attached = action === 'hold' || carrying && !reach || action === 'pickup' && u >= contactPhase && canPlace ||
      action === 'release' && (u < contactPhase || !canPlace);
    const arms = [-1, 1].map((side, index) => {
      const root = [shoulder[0] + side * blend(21, 14, go.view), shoulder[1] + 4];
      const swing = direction * (index === near ? 1 : -1) * go.armSwing;
      const idle = [root[0] + side * blend(5, 2, go.view) + swing, root[1] + 49 - Math.abs(swing) * .22];
      const carry = [shoulder[0] + direction * 36, shoulder[1] + 26];
      let tip = carrying && index === near ? carry : idle;
      if (reach && index === near) {
        if (action === 'pickup') tip = u < contactPhase ? offset(idle, contact, approach) : offset(contact, carry, leave);
        if (action === 'reach') tip = offset(idle, contact, approach);
        if (action === 'hold') tip = Array.isArray(target) ? contact : carry;
        if (action === 'release') tip = u < contactPhase ? offset(carry, contact, approach) : offset(contact, idle, leave);
      }
      // Include the palm offset in the solve, then end the sleeve five units before the grip.
      const arm = chain(root, tip, 27, 30, side);
      const angle = Math.atan2(arm.end[1] - arm.joint[1], arm.end[0] - arm.joint[0]);
      return {...arm, end: offset(arm.joint, arm.end, 25 / 30), angle, hand: arm.end};
    });
    const hand = arms[near].hand;
    const reached = reach && Math.hypot(contact[0] - hand[0], contact[1] - hand[1]) < 5;
    return {go, shoulder, hip, head, gaze, legs, arms, near, hand: world(hand),
      feet: legs.map(leg => world([leg.end[0], leg.end[1] + 7])), reached, attached,
      facing: gaze >= 0 ? 1 : -1, scale};
  }

  function ellipse(x, y, rx, ry) {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    return p;
  }

  let crayonGrain;
  function crayonTile() {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    const g = tile.getContext('2d');
    const hash = n => {
      const a = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
      const b = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
      return ((b ^ (b >>> 16)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 970; i++) {
      const x = hash(i * 3 + 101) * 96, y = hash(i * 3 + 473) * 96, w = .35 + hash(i * 3 + 627) * 1.8;
      g.fillStyle = i % 3 ? '#FFF2D461' : '#58384950';
      g.fillRect(x, y, w, .5 + w * .48);
    }
    g.lineWidth = .55;
    for (let i = 0; i < 280; i++) {
      const x = hash(i * 3 + 5057) * 96, y = hash(i * 3 + 301) * 96;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1 + hash(i * 4 + 806) * 5, y - 3);
      g.strokeStyle = i % 2 ? '#4A31572A' : '#FFEEBC36'; g.stroke();
    }
    return tile;
  }

  // Texture moves with the painted pieces and leaves their color and silhouette readable.
  function color(g, outline, base, edge = 1.25) {
    if (paper) {
      g.save();
      g.shadowColor = '#4A383449'; g.shadowBlur = 2.7;
      g.shadowOffsetX = .9; g.shadowOffsetY = 1.7;
      g.fillStyle = window.PaperCollage.texture(g, base); g.fill(outline); g.restore();
      g.strokeStyle = edge > 1.25 ? '#FFF3D9CF' : '#FFF3CF75'; g.lineWidth = edge; g.stroke(outline);
      return;
    }
    crayonGrain ??= crayonTile();
    g.fillStyle = base; g.fill(outline);
    g.fillStyle = g.createPattern(crayonGrain, 'repeat'); g.fill(outline);
    g.strokeStyle = '#6F445E42'; g.lineWidth = .85; g.stroke(outline);
  }

  function mark(g, path, shade, width = 1.7) {
    g.strokeStyle = shade; g.lineWidth = width; g.lineCap = 'round';
    g.stroke(new Path2D(path));
  }

  function face(g, p, actor, skin, blush, expression) {
    g.save();
    g.translate(...p.head);
    g.scale(1.11 - .06 * p.go.view, 1.09);
    const hair = actor.look === 'waves' ? '#624037' : actor.look === 'cap' ? '#493449' : '#413141';
    const h = p.gaze * (4 + 7 * p.go.view);
    const silhouette = {
      long: 'M-34 8 C-39 -11 -35 -32 -23 -38 C-8 -47 23 -41 32 -28 Q38 -17 35 8 L39 42 Q28 51 20 39 L-27 44 Q-39 42 -34 8Z',
      bob: 'M-32 9 C-38 -5 -35 -30 -23 -36 C-9 -47 21 -41 29 -30 Q39 -19 34 14 L34 23 Q20 29 7 25 L-25 24 Q-33 21 -32 9Z',
      waves: 'M-34 7 Q-44 -3 -34 -12 Q-46 -27 -30 -32 Q-30 -46 -10 -41 Q1 -50 13 -42 Q29 -49 32 -34 Q48 -28 37 -13 Q46 -1 35 10 Q37 30 24 24 L-23 25 Q-35 30 -34 7Z',
      cap: 'M-32 5 C-40 -14 -28 -37 -8 -40 Q20 -43 31 -25 L34 8 Q19 21 -22 18Z',
      swept: 'M-34 3 C-42 -16 -27 -36 -13 -36 Q1 -45 14 -40 Q24 -43 36 -46 Q31 -35 25 -29 Q39 -25 34 -7 L31 13 L-21 18Z',
    }[actor.look];
    color(g, new Path2D(silhouette), hair, 2.5);
    color(g, ellipse(-28 + h * .55, 4, 6.5, 8), skin);
    color(g, ellipse(28 + h * .55, 4, 6.5, 8), skin);
    color(g, new Path2D(`M${h-29} -14 Q${h-28} -30 ${h} -31 Q${h+29} -30 ${h+29} -9 L${h+28} 8 C${h+27} 25 ${h+8} 32 ${h} 31 C${h-22} 30 ${h-31} 19 ${h-29} -14Z`), skin);
    const fringe = actor.look === 'swept'
      ? 'M-32 -9 Q-31 -38 2 -40 Q24 -42 33 -33 Q22 -20 -7 -21 L-25 -10 Q-28 -5 -32 -9Z'
      : 'M-33 -6 Q-36 -32 -11 -38 Q13 -45 31 -29 Q36 -22 31 -10 Q19 -11 13 -22 L12 -12 Q2 -13 -4 -22 Q-10 -12 -22 -9 L-24 -18Z';
    color(g, new Path2D(fringe), hair);
    if (actor.look === 'cap') {
      color(g, new Path2D('M-34 -22 Q-35 -44 -12 -47 Q14 -52 26 -37 L30 -26 Q39 -26 41 -23 Q34 -17 15 -20Z'), actor.accent);
      mark(g, 'M-27 -30 Q-13 -47 5 -42', '#FFF3CF99');
    } else {
      mark(g, 'M-27 -25 Q-13 -36 3 -35 M-21 -26 Q-13 -31 -4 -31', '#DDB2A169');
      if (actor.look === 'bob') mark(g, 'M-26 -17 l10 -4 m-8 7 l9 -4', actor.accent, 2.7);
    }
    const eye = h * 1.26;
    const eyeSpacing = 11 - 2.9 * p.go.view;
    const worried = expression === 'worry', surprised = expression === 'surprise';
    g.fillStyle = blush; g.globalAlpha *= .58;
    g.fill(ellipse(eye - 19, 12, 5.4, 2.8)); g.fill(ellipse(eye + 18, 12, 5.4, 2.8));
    g.globalAlpha /= .58; g.fillStyle = ink;
    const blink = .8 + .2 * Math.abs(p.gaze);
    g.fill(ellipse(eye - eyeSpacing, 2, 2.6, 3.8 * blink)); g.fill(ellipse(eye + eyeSpacing, 2, 2.6, 3.8 * blink));
    g.fillStyle = '#FFF4DC';
    g.fill(ellipse(eye - eyeSpacing + .8, .6, .8, 1)); g.fill(ellipse(eye + eyeSpacing + .8, .6, .8, 1));
    mark(g, `M${eye-eyeSpacing-3.5} -5 q3 ${worried ? -4 : -2} 7 -2 M${eye+eyeSpacing-3.5} -7 q4 -1 7 ${worried ? 3 : 1}`, hair, 1.25);
    mark(g, `M${eye+1} 8 q4 1 2 3`, blush, 1.3);
    if (surprised) {g.fillStyle = ink; g.fill(ellipse(eye + 3, 18, 3.2, 3.5));}
    else mark(g, `M${eye-2} 17 q5 ${worried ? -2 : expression === 'smile' ? 7 : 3} 9 -1`, ink, 1.7);
    g.restore();
  }

  function draw(context, id, options = {}) {
    const actor = actors.get(id);
    if (!actor) throw Error('StoryFigures 未定义角色 ' + id);
    const p = solve(options);
    const [skin, blush] = palette[actor.skin];
    const width = 244, height = 244, anchorX = 122, anchorY = 222;
    const density = Math.min(5, Math.max(1, Math.ceil(p.scale)));
    if (!actorLayers.has(id)) actorLayers.set(id, document.createElement('canvas'));
    const layer = actorLayers.get(id);
    if (layer.width !== width * density || layer.height !== height * density) {
      layer.width = width * density; layer.height = height * density;
    }
    const g = layer.getContext('2d');
    g.setTransform(density, 0, 0, density, 0, 0);
    g.clearRect(0, 0, width, height);
    g.save(); g.translate(anchorX, anchorY);
    g.save(); g.globalAlpha *= .16; g.fillStyle = '#595270'; g.fill(ellipse(0, .5, 27, 4.5)); g.restore();
    for (const index of [1 - p.near, p.near]) {
      const leg = p.legs[index];
      const [x, y] = leg.end;
      const toe = 4 * p.go.view;
      color(g, sleeve(leg.root, leg.joint, leg.end, [9, 7.1, 5.7]).outline, index === p.near ? '#536F80' : '#405365');
      g.save(); g.translate(x, y); g.rotate(p.go.footRoll[index]); g.scale(p.facing, 1);
      const shoe = new Path2D(`M-6 -4 Q-1 -6 4 -3 Q${8+toe} -3 ${10+toe} 0
        Q${14+toe} 3 ${10+toe} 6 Q${1+toe} 8 -6 6 Q-9 2 -6 -4Z`);
      color(g, shoe, index === p.near ? '#55434A' : '#483746');
      mark(g, `M-5 5 q6 1 ${14+toe} 0`, '#FEE4BD9A', 1.15);
      g.restore();
    }
    function arm(index) {
      const part = p.arms[index];
      const shape = sleeve(part.root, part.joint, part.end, [10, 8.4, 5.7]);
      color(g, shape.outline, actor.coat);
      g.save(); g.translate(...part.end); g.rotate(part.angle);
      color(g, new Path2D('M-2 -5 Q2 -7 5 -5 Q10 -4 11.5 0 Q11.5 5 6.5 6 Q2 7 -2 4Z'), skin);
      mark(g, 'M5 -3.5 Q3 0 6.5 1.7', blush, 1.1);
      g.restore();
      mark(g, `M${part.end[0]-Math.sin(part.angle)*5} ${part.end[1]+Math.cos(part.angle)*5} l${Math.sin(part.angle)*10} ${-Math.cos(part.angle)*10}`, actor.accent);
    }
    arm(1 - p.near);
    const [hx, hy] = p.hip, [sx, sy] = p.shoulder;
    const shoulderWidth = blend(29, 21, p.go.view), hem = blend(29, 23, p.go.view);
    const coat = new Path2D(`M${sx-7} ${sy-5} Q${sx-shoulderWidth} ${sy-9} ${sx-shoulderWidth} ${sy+13}
      Q${hx-21} ${hy-7} ${hx-hem} ${hy+6} Q${hx} ${hy+16} ${hx+hem} ${hy+6}
      Q${hx+24} ${hy-12} ${sx+shoulderWidth} ${sy+13} Q${sx+shoulderWidth} ${sy-9} ${sx+7} ${sy-5}Z`);
    color(g, coat, actor.coat, 2.3);
    color(g, ellipse(sx, sy - 4, 10, 8), skin);
    color(g, new Path2D(`M${sx-15} ${sy-1} Q${sx} ${sy+12} ${sx+14} ${sy-1} l-1 8 q-14 10 -27 0Z`), actor.accent);
    mark(g, `M${sx+3+p.gaze*3} ${sy+17} Q${sx+2} ${sy+38} ${hx+4+p.gaze*3} ${hy+5}
      M${hx-16} ${hy-13} q4 1 9 -1`, '#F9E6BFAC', 1.6);
    arm(p.near);
    face(g, p, actor, skin, blush, options.expression);
    g.restore();
    context.drawImage(layer, p.go.x - anchorX * p.scale, p.go.y - anchorY * p.scale, width * p.scale, height * p.scale);
    return {hand: p.hand, feet: p.feet, reached: p.reached, attached: p.attached, facing: p.facing};
  }

  window.StoryFigures = {draw, pose(options) {
    const {hand, feet, reached, attached, facing} = solve(options);
    return {hand, feet, reached, attached, facing};
  }};
}
