import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCanvas} from '@napi-rs/canvas';
import {pixelCastRuntime} from '../server/pixel-cast.js';
import {figureMotionRuntime} from '../server/figure-motion.js';
import {pixelStageRuntime} from '../server/pixel-stage.js';

const cast = ['bob', 'waves', 'cap', 'swept', 'long'].map((look, i) => ({
  id: look, look, skin: ['light', 'warm', 'deep'][i % 3], coat: '#468FA5', accent: '#ED8774',
}));
globalThis.document = {createElement: () => createCanvas(1, 1)};
globalThis.window = {};
figureMotionRuntime();
pixelCastRuntime(cast);
pixelStageRuntime();
const {PixelCast, PixelStage} = window;

function componentCount({width, height, data}) {
  const visited = new Set();
  let count = 0;
  for (let index = 0; index < width * height; index++) {
    if (!data[index * 4 + 3] || visited.has(index)) continue;
    count++;
    const queue = [index];
    visited.add(index);
    for (const point of queue) {
      const col = point % width;
      const adjacent = [point - width, point + width];
      if (col) adjacent.push(point - 1);
      if (col < width - 1) adjacent.push(point + 1);
      for (const next of adjacent) {
        if (!data[next * 4 + 3] || visited.has(next)) continue;
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return count;
}

test('the sprite stays joined through every view, hairstyle and action', () => {
  const canvas = createCanvas(180, 110);
  const g = canvas.getContext('2d');
  for (const {id} of cast) for (const view of ['front', 'three-quarter', 'profile']) {
    for (const facing of [-1, 1]) for (const action of ['idle', 'look', 'walk', 'wave', 'reach', 'crouch', 'pickup', 'hold', 'release', 'turn']) {
      for (let frame = 0; frame <= 24; frame++) {
        const u = frame / 24;
        const options = {x: 89, y: 90, scale: .63, facing, view, action, expression: 'smile', grip: action === 'crouch', u, toX: 89 + 34 * facing};
        g.clearRect(0, 0, canvas.width, canvas.height);
        const attachment = PixelCast.draw(g, id, options);
        assert.deepEqual(attachment, PixelCast.measure(id, options));
        assert.deepEqual([attachment.hand.x, attachment.hand.y], [...attachment.hand]);
        assert.equal(componentCount(g.getImageData(0, 0, canvas.width, canvas.height)), 1,
          [id, view, facing, action, frame].join(' / '));
      }
    }
  }
});

test('a cast draw hidden by a clip or painted over does not pass verification', () => {
  const g = createCanvas(180, 110).getContext('2d');
  const options = {x: 89, y: 90, view: 'three-quarter'};
  PixelCast.beginFrame();
  g.save();
  g.rect(0, 0, 2, 2);
  g.clip();
  PixelCast.draw(g, 'bob', options);
  g.restore();
  assert.equal(PixelCast.saw('bob', g), false);

  PixelCast.draw(g, 'bob', options);
  assert.equal(PixelCast.saw('bob', g), true);
  g.fillStyle = '#EFC36B';
  g.fillRect(0, 0, 180, 110);
  assert.equal(PixelCast.saw('bob', g), false);
});

test('pixel lighting uses hard color steps and reproduces the same frame', () => {
  const canvas = createCanvas(100, 80);
  const g = canvas.getContext('2d');
  function frame() {
    PixelStage.ramp(g, 0, 0, 100, 80, ['#203052', '#537496', '#81B1AF']);
    PixelStage.light(g, {x: 49, y: 41, rx: 12, ry: 9, colors: ['#AC836C', '#DE976A', '#F8D480']});
    PixelStage.reflection(g, {x: 50, y: 52, width: 20, depth: 20, colors: ['#F8D480', '#AC836C'], phase: 1});
    return g.getImageData(0, 0, 100, 80).data;
  }
  const first = frame();
  assert.deepEqual(first, frame());
  assert.deepEqual([...g.getImageData(49, 41, 1, 1).data], [248, 212, 128, 255]);
  assert.equal(new Set(Array.from({length: first.length / 4}, (_, i) => first.slice(i * 4, i * 4 + 4).join(','))).size, 6);
});

test('a planted foot keeps its ground position on a sloped walk', () => {
  const track = window.FigureMotion.groundedWalk;
  const distance = 58, rise = -9;
  let previous;
  let stanceFrames = 0, liftedFrames = 0;
  for (let frame = 0; frame <= 120; frame++) {
    const walk = track(distance, rise, frame / 120, [-4, 4], 7, 3.7);
    assert.ok(walk.feet.some(foot => foot.lift === 0), 'one foot carries the weight');
    walk.feet.forEach((foot, i) => {
      if (foot.lift > 0) liftedFrames++;
      if (previous && !foot.lift && !previous.feet[i].lift) {
        const before = previous.feet[i];
        assert.ok(Math.abs(before.x + previous.advance - foot.x - walk.advance) < .001);
        assert.ok(Math.abs(before.y + previous.height - foot.y - walk.height) < .001);
        stanceFrames++;
      }
    });
    previous = walk;
  }
  assert.ok(stanceFrames > 25 && liftedFrames > 25);
});

test('the hand travels toward a low target while both soles stay planted', () => {
  const options = {action:'pickup', x:89, y:90, target:[114, 81], grip:false};
  const start = PixelCast.measure('bob', {...options, u:0});
  const contact = PixelCast.measure('bob', {...options, u:.58});
  const end = PixelCast.measure('bob', {...options, u:1});
  assert.deepEqual(start.feet, contact.feet);
  assert.deepEqual(contact.feet, end.feet);
  assert.equal(start.attached, false);
  assert.equal(contact.attached, true);
  assert.ok(Math.hypot(contact.hand.x - 114, contact.hand.y - 81) <= 3);
  assert.ok(end.hand.y < contact.hand.y - 5);

  const far = PixelCast.measure('bob', {...options, target:[169, 81], u:.58});
  assert.equal(far.attached, false);
  assert.equal(PixelCast.measure('bob', {...options, action:'release', carrying:true, u:1}).attached, false);
});

test('the pixel walk keeps the head level and alternates low steps', () => {
  const canvas = createCanvas(180, 110);
  const g = canvas.getContext('2d');
  const feetLifted = new Set();
  const headRows = new Set();
  for (let frame = 0; frame <= 90; frame++) {
    g.clearRect(0, 0, 180, 110);
    const {feet} = PixelCast.draw(g, 'bob', {
      action: 'walk', view: 'profile', x: 42, toX: 137, y: 90, u: frame / 90,
    });
    feet.forEach(({planted, point}, index) => {
      if (!planted) feetLifted.add(index);
      assert.ok(point[1] >= 87 && point[1] <= 90.5, 'shoe stays close to the ground');
    });
    const pixels = g.getImageData(0, 0, 180, 90).data;
    const first = pixels.findIndex((alpha, index) => index % 4 === 3 && alpha > 0);
    assert.ok(first > 0);
    headRows.add(Math.floor(first / (180 * 4)));
  }
  assert.deepEqual([...feetLifted].sort(), [0, 1]);
  assert.equal(headRows.size, 1);
});

test('the preview verifier accepts horizontal facing and rejects whole-actor tilt', () => {
  const g = createCanvas(180, 110).getContext('2d');
  window.FigureMotion.beginFrame();
  g.scale(-1, 1);
  assert.doesNotThrow(() => PixelCast.draw(g, 'bob', {x:-90, y:90}));
  g.rotate(.22);
  assert.throws(() => PixelCast.draw(g, 'bob', {x:-90, y:90}), /整体旋转或倾斜/);
});
