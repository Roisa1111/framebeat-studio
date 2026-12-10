// Exported into the native canvas sandbox and used by the same code in preview and render.
export function figureMotionRuntime() {
  const unit = (from, to) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  };
  const along = (point, direction, distance) => [
    point[0] + direction[0] * distance, point[1] + direction[1] * distance,
  ];
  const edge = (point, direction, width) => along(point, [-direction[1], direction[0]], width);
  const xy = point => point.join(' ');

  function elbow(shoulder, wrist, upper, forearm, side = 1) {
    const direction = unit(shoulder, wrist);
    const actual = Math.hypot(wrist[0] - shoulder[0], wrist[1] - shoulder[1]);
    const reach = Math.min(upper + forearm, Math.max(1, Math.abs(upper - forearm), actual));
    const run = (upper * upper - forearm * forearm + reach * reach) / (2 * reach);
    const rise = Math.sqrt(Math.max(0, upper * upper - run * run));
    return edge(along(shoulder, direction, run), direction, side * rise);
  }

  // Two-bone circle intersection with a fixed bend side, as in DragonBonesJS IKConstraint._computeB.
  // https://github.com/DragonBones/DragonBonesJS/blob/master/DragonBones/src/dragonBones/armature/Constraint.ts
  // Return the reachable end as well as the joint, so the hand, shoe and prop share that solved point.
  function chain(root, target, upper, lower, side = 1) {
    const dx = target[0] - root[0], dy = target[1] - root[1];
    const distance = Math.hypot(dx, dy);
    const axis = distance ? [dx / distance, dy / distance] : [0, 1];
    const reach = Math.min(upper + lower - .001, Math.max(Math.abs(upper - lower) + .001, distance));
    const run = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach);
    const height = Math.sqrt(Math.max(0, upper ** 2 - run ** 2));
    return {root, joint: edge(along(root, axis, run), axis, side * height), end: along(root, axis, reach)};
  }

  function sleeve(shoulder, elbow, wrist, radii) {
    const upper = unit(shoulder, elbow), lower = unit(elbow, wrist);
    const reach = Math.min(Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1]),
      Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]));
    const round = Math.min(reach * .38, radii[1] * 1.65);
    const before = along(elbow, upper, -round), after = along(elbow, lower, round);
    const across = unit([0, 0], [upper[0] + lower[0], upper[1] + lower[1]]);
    const side = sign => ({
      start: xy(edge(shoulder, upper, sign * radii[0])),
      before: xy(edge(before, upper, sign * radii[1])),
      bend: xy(edge(elbow, across, sign * radii[1])),
      after: xy(edge(after, lower, sign * radii[1])),
      cuff: xy(edge(wrist, lower, sign * radii[2])),
    });
    const a = side(1), b = side(-1);
    const outline = new Path2D(`M${a.start} L${a.before} Q${a.bend} ${a.after} L${a.cuff}
      L${b.cuff} L${b.after} Q${b.bend} ${b.before} L${b.start}Z`);
    const seam = new Path2D(`M${a.cuff}L${b.cuff}`);
    return {outline, seam, angle: Math.atan2(lower[1], lower[0])};
  }

  const clamp = value => Math.min(1, Math.max(0, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = value => {
    const p = clamp(value);
    return p * p * (3 - 2 * p);
  };

  function travel(u) {
    const ramp = .12;
    if (u < ramp) return u * u / (2 * ramp * (1 - ramp));
    if (u > 1 - ramp) return 1 - travel(1 - u);
    return (u - ramp / 2) / (1 - ramp);
  }

  // Feet use world anchors. The pelvis moves independently between them.
  function groundedWalk(distance, rise, u, stance, stride, lift) {
    if (!distance) return {advance: 0, height: 0, feet: stance.map(x => ({x, y: 0, lift: 0})), swing: 0, weight: 0};
    const steps = Math.max(2, Math.ceil(distance / stride));
    const progress = travel(clamp(u)), phase = steps * progress, step = distance / steps;
    const motion = ease(phase / .7) * ease((steps - phase) / .7);
    const advance = distance * progress, height = rise * progress;
    const feet = stance.map((rest, index) => {
      const last = steps - 1 - ((steps - 1 - index) % 2);
      const turn = Math.min(last, Math.max(index, Math.floor((phase - index) / 2) * 2 + index));
      const swing = clamp((phase - turn - .10) / .78);
      const landing = t => t >= steps - 2 ? distance + rest : (t + 1.24) * step + rest * .35;
      const from = turn === index ? rest : landing(turn - 2), to = landing(turn);
      const heightAt = x => rise * clamp(x / distance);
      const move = ease((swing - .06) / .88);
      const up = swing > 0 && swing < 1 ? Math.sin(Math.PI * swing) ** 2 * lift * Math.min(1, step / 5) : 0;
      return {x: mix(from, to, move) - advance,
        y: mix(heightAt(from), heightAt(to), move) - up - height, lift: up};
    });
    return {advance, height, feet, swing: Math.cos(Math.PI * phase) * motion, weight: Math.sin(Math.PI * phase) * motion};
  }

  let checking = false;
  const seen = new Set();
  function beginFrame() {
    checking = true;
    seen.clear();
  }
  function actor(g, id, point, height) {
    if (!checking) return;
    const matrix = g.getTransform();
    const scale = Math.max(.01, Math.abs(matrix.a), Math.abs(matrix.d));
    if (matrix.d < 0 || Math.max(Math.abs(matrix.b), Math.abs(matrix.c)) / scale > .035) {
      throw Error('角色 ' + id + ' 绕整体旋转或倾斜。保持脚底支点，用下蹲、关节与重心变化完成动作。');
    }
    const center = matrix.transformPoint({x: point[0], y: point[1]});
    if (center.x >= 0 && center.x < g.canvas.width && center.y >= -height * .20 && center.y < g.canvas.height) seen.add(id);
  }

  window.FigureMotion = {elbow, chain, sleeve, groundedWalk, ease, travel, beginFrame, actor, saw: id => seen.has(id)};
}
