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

  window.FigureMotion = {elbow, chain, sleeve};
}
