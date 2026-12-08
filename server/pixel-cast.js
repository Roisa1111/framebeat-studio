export const pixelCastContract = `
像素人物用 PixelCast.draw(g,id,{x,y,scale,facing,view,expression,action,u})。id 使用 STORY.cast 的 lead 或 partner。g 是原始像素小画布的 2D context，x,y 是脚下坐标，scale=1 的像素角色约高 74 格。view 是 three-quarter 或 profile，expression 是 calm、smile、worry 或 listen，action 是 idle、walk、look、wave 或 reach。u 为 0–1。返回 hand=[x,y] 可接道具。walk 使用 x、toX 从起点走到终点。
有 timeline.visual.onScreen 的镜头，在镜头中段直接用 PixelCast.draw 绘制其中的人。一个可直接运行的例子是 PixelCast.draw(g,"lead",{x:132,y:151,scale:1,facing:1,view:"three-quarter",expression:"smile",action:"look",u:shot.progress})。要拍脸用同一人物的近景构图，情绪靠眼神、眉眼和嘴角变化传达。角色轮廓、头发、眼睛、袖口和肤色由工具画，手部与道具通过返回的 hand 接触，不在人物上再画第二套手臂。衣料、地面和背景的纹理留在各自的材质上。
分镜的颜色是各镜强调色。保持角色独立的肤色、发色和服色。需要给最终画布整体限色时，使用 [...new Set([...环境色, ...PixelCast.palette()])] 作为色表，先给角色留下原色。优先只给环境层做限色。画面用有来源的边缘光、白衣饱和度和背景冷暖来表达情绪。
`;

// Integer scanlines keep the character readable on the same small grid as the scene.
export function pixelCastRuntime(cast) {
  const people = new Map(cast.map(actor => [actor.id, actor]));
  const seen = new Set();
  const layer = document.createElement('canvas');
  layer.width = 85;
  layer.height = 84;
  const p = layer.getContext('2d');
  const {chain} = window.FigureMotion;
  const ink = '#252139';
  const colors = {
    light: ['#FFE2BE', '#E9A783', '#BD5E68'],
    warm: ['#EABC88', '#C78762', '#A34F61'],
    deep: ['#BF855E', '#985B4D', '#803E5A'],
  };
  const tone = (hex, value) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255,
    parseInt(hex.slice(i, i + 2), 16) + value)).toString(16).padStart(2, '0')).join('');
  const palette = () => [...new Set([ink, '#4D516F', '#687581', '#BDA08D', '#543440', '#32263D', '#684651', '#5C3D51',
    '#6E4858', '#FAE9AD', '#735044', '#FDF0D5', '#FFF7E7', '#8E5157', ...cast.flatMap(actor => {
      const coat = actor.coat || '#7A9AAB', accent = actor.accent || '#D78F74';
      return [...(colors[actor.skin] || colors.light), coat, accent, ...[-32, -25, -24, 15, 17, 28].map(n => tone(coat, n))];
    })])];

  function fill(points, color) {
    p.fillStyle = color;
    const top = Math.min(...points.map(([, y]) => y)), bottom = Math.max(...points.map(([, y]) => y));
    for (let y = Math.floor(top); y < bottom; y++) {
      const edges = [];
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
        if ((ay <= y + .5) !== (by <= y + .5)) edges.push(ax + (bx - ax) * (y + .5 - ay) / (by - ay));
      }
      edges.sort((a, b) => a - b);
      for (let i = 0; i + 1 < edges.length; i += 2) {
        const left = Math.ceil(edges[i] - .5), right = Math.ceil(edges[i + 1] - .5);
        p.fillRect(left, y, right - left, 1);
      }
    }
  }
  const block = (x, y, w, h, c) => {p.fillStyle = c; p.fillRect(x, y, w, h);};

  function stroke(points, widths, color) {
    const x0 = Math.floor(Math.min(...points.map(([x]) => x)) - 5), x1 = Math.ceil(Math.max(...points.map(([x]) => x)) + 5);
    const y0 = Math.floor(Math.min(...points.map(([, y]) => y)) - 5), y1 = Math.ceil(Math.max(...points.map(([, y]) => y)) + 5);
    const segments = points.slice(1).map(([x, y], i) => {
      const [ax, ay] = points[i], dx = x - ax, dy = y - ay;
      return {ax, ay, dx, dy, length: dx * dx + dy * dy, w0: widths[i], w1: widths[i + 1]};
    });
    p.fillStyle = color;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const inside = segments.some(({ax, ay, dx, dy, length, w0, w1}) => {
        const q = Math.max(0, Math.min(1, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / (length || 1)));
        return (x + .5 - ax - dx * q) ** 2 + (y + .5 - ay - dy * q) ** 2 <= (w0 + (w1 - w0) * q) ** 2;
      });
      if (inside) p.fillRect(x, y, 1, 1);
    }
  }

  function draw(g, id, {x = 0, y = 0, scale = 1, facing = 1, view = 'three-quarter', expression = 'calm',
    action = 'idle', u = 0, toX = x} = {}) {
    const actor = people.get(id);
    if (!actor) throw Error('像素角色未定义 ' + id);
    const [skin, shade, blush] = colors[actor.skin] || colors.light;
    const coat = actor.coat || '#7A9AAB', accent = actor.accent || '#D78F74';
    const hair = actor.look === 'waves' ? '#543440' : '#32263D';
    const long = actor.look === 'long', profile = view === 'profile';
    const t = Math.min(1, Math.max(0, u));
    const moving = action === 'walk' && x !== toX;
    const distance = toX - x, dir = moving ? Math.sign(distance) : facing < 0 ? -1 : 1;
    const step = moving ? Math.sin(t * Math.PI * 2 * Math.max(1, Math.round(Math.abs(distance) / (36 * scale)))) : 0;
    const swing = Math.round(4 * step);
    const bob = moving ? -Math.round(Math.sin(t * Math.PI) * Math.abs(step)) : 0;
    const gesture = Math.sin(Math.PI * t);
    const hand = action === 'wave' ? [64 + Math.round(2 * Math.sin(t * 4 * Math.PI) * gesture), 54 - Math.round(17 * gesture)] :
      action === 'reach' ? [59 + Math.round(10 * gesture), 55 - Math.round(3 * gesture)] : [55 - swing, 61];
    const arm = chain([52, 46], hand, 10, 8.4, 1);
    const [hx, hy] = arm.end.map(Math.round);
    const y0 = 75;
    p.clearRect(0, 0, layer.width, layer.height);
    const baseX = Math.round((moving ? x + distance * t : x) - layer.width * scale / 2);
    const baseY = Math.round(y - y0 * scale);
    const leg = (left, delta, lift, color) => {
      const at = left + delta;
      fill([[left, 59], [left + 8, 59], [at + 7, 71 - lift], [at, 71 - lift]], color);
      fill([[at - 2, 69 - lift], [at + 8, 69 - lift], [at + 11, 72 - lift], [at + 10, 75 - lift], [at - 2, 75 - lift]], ink);
      block(at, 72 - lift, 8, 1, '#BDA08D');
    };
    leg(33, swing, Math.max(0, -Math.sign(swing) * 2), '#4D516F');
    leg(44, -swing, Math.max(0, Math.sign(swing) * 2), '#687581');
    p.save();
    p.translate(0, bob);
    if (long) {
      fill([[22, 18], [27, 9], [55, 10], [62, 20], [62, 34], [65, 49], [59, 57],
        [50, 50], [29, 54], [19, 50], [22, 40]], hair);
      fill([[24, 25], [27, 42], [23, 48], [30, 49], [34, 38], [28, 21]], '#684651');
      fill([[56, 24], [58, 44], [63, 49], [58, 51], [54, 44]], '#5C3D51');
    }
    fill([[32, 42], [37, 39], [49, 39], [55, 43], [57, 59], [54, 64], [29, 64], [29, 51]], ink);
    fill([[33, 43], [38, 41], [48, 41], [53, 45], [55, 59], [52, 62], [31, 62], [32, 49]], coat);
    fill([[46, 42], [52, 45], [55, 59], [51, 62], [43, 62], [47, 55]], tone(coat, -32));
    fill([[38, 42], [42, 46], [47, 42], [49, 44], [43, 49], [36, 45]], accent);
    block(42, 49, 1, 10, tone(coat, -24));
    block(38, 52, 2, 1, tone(coat, 28));
    fill([[33, 46], [30, 46], [27, 58 + swing], [30, 61 + swing], [33, 58 + swing]], tone(coat, -25));
    stroke([arm.root, arm.joint, arm.end], [3.8, 3.4, 2.8], ink);
    stroke([arm.root, arm.joint, arm.end], [2.8, 2.5, 2], tone(coat, 17));
    fill([[hx - 3, hy - 2], [hx + 1, hy - 3], [hx + 3, hy - 1], [hx + 2, hy + 2], [hx - 1, hy + 3], [hx - 3, hy + 1]], skin);
    fill([[38, 35], [48, 35], [47, 43], [41, 45], [37, 42]], shade);
    fill([[22, 17], [25, 11], [33, 7], [49, 7], [57, 11], [61, 17], [60, 31], [57, 36],
      [51, 40], [35, 41], [26, 36], [22, 29]], ink);
    fill([[25, 19], [30, 13], [47, 12], [56, 16], [58, 25], [61, 29], [58, 31], [57, 34],
      [52, 38], [45, 40], [35, 39], [28, 34], [25, 30]], skin);
    fill([[26, 27], [31, 29], [32, 35], [42, 38], [52, 37], [56, 34], [54, 38], [48, 40], [35, 39], [28, 35]], shade);
    fill([[22, 19], [25, 12], [31, 8], [37, 6], [49, 7], [57, 11], [59, 17], [55, 20],
      [48, 18], [43, 14], [37, 21], [31, 23], [29, 29], [24, 26]], hair);
    fill([[26, 16], [31, 11], [38, 9], [48, 10], [44, 12], [34, 12], [30, 16]], '#6E4858');
    if (actor.look === 'cap') fill([[24, 14], [30, 7], [47, 5], [56, 9], [58, 13], [64, 14], [61, 17], [45, 17], [36, 15]], accent);
    else if (actor.look === 'bob' || long) {block(29, 21, 5, 2, accent);block(30, 20, 3, 1, '#FAE9AD');}
    if (long) fill([[25, 24], [30, 24], [30, 36], [29, 44], [31, 47], [26, 46], [22, 42], [23, 35]], hair);
    const gaze = action === 'look' ? Math.round(gesture * 2) : 0;
    const closed = expression === 'listen' && t > .43 && t < .69;
    const eye = ex => {
      block(ex, 25, 4, 1, '#735044');
      if (closed) block(ex + 1, 29, 4, 1, ink);
      else {
        block(ex, 28, 5, 3, '#FDF0D5'); block(ex + 1 + gaze, 28, 2, 3, ink);
        block(ex + 1 + gaze, 28, 1, 1, '#FFF7E7');
      }
    };
    if (!profile) eye(37);
    eye(profile ? 49 : 50);
    block(profile ? 47 : 35, 33, profile ? 4 : 5, 2, blush);
    if (!profile) block(54, 33, 3, 1, blush);
    block(46, 35, 4, 1, '#8E5157');
    if (expression === 'smile') {block(47, 36, 3, 1, '#8E5157');block(49, 35, 2, 1, '#8E5157');}
    if (expression === 'worry') block(46, 34, 2, 1, '#8E5157');
    p.restore();
    g.save(); g.translate(baseX + (dir < 0 ? layer.width * scale : 0), baseY); g.scale(dir, 1);
    g.imageSmoothingEnabled = false;
    g.drawImage(layer, 0, 0, Math.round(layer.width * scale), Math.round(layer.height * scale));
    const box = g.getTransform().transformPoint({x: 42 * scale, y: 30 * scale});
    if (box.x >= 0 && box.x < g.canvas.width && box.y >= 0 && box.y < g.canvas.height) seen.add(id);
    g.restore();
    return {hand: [baseX + (dir < 0 ? layer.width - hx : hx) * scale, baseY + (hy + bob) * scale]};
  }

  window.PixelCast = {draw, palette, beginFrame: () => seen.clear(), saw: id => seen.has(id)};
}
