import assert from 'node:assert/strict';
import test from 'node:test';
import {figureMotionRuntime} from '../server/figure-motion.js';
import {storyFiguresRuntime} from '../server/story-figures.js';
import {readStoryDirection, storyIdentity, storySource} from '../server/story-direction.js';
import {frameDesign, hasCameraPlan, hasSceneDesign} from '../server/scene-design.js';
import {castFocus, featuredShots} from '../server/cast-focus.js';
import {lightingIssues, neededLight, sceneExposure, sceneTone} from '../server/scene-lighting.js';

test('story drafts belong to one song, clip, caption track and selection', () => {
  const project = {assetId: 'a', styleId: 'crayon', ratio: 'landscape', offset: 0, frames: 192};
  const lyrics = [[1, 2, '一张折好的纸藏在门缝。']];
  const source = storySource(project, lyrics);
  const candidate = {title: '门缝', setting: '旧车站', premise: '风把纸吹到门口。',
    turn: '门缝夹住了纸。', ending: '纸在日光下展开。', motif: '浅蓝纸页',
    evidence: [{line: 1, reason: '用纸的传递表现等候。'}]};
  const draft = {source, selectedId: 'object', candidates: [
    {...candidate, mode: 'object', cast: []},
    {...candidate, mode: 'solo', cast: [{look: 'bob'}]},
  ]};
  const first = readStoryDirection(draft, source, lyrics.length, 8);
  const alternate = readStoryDirection(draft, source, lyrics.length, 8, 'solo');
  assert.equal(first.selectedId, 'object');
  assert.equal(alternate.selectedId, 'solo');
  assert.notEqual(storyIdentity(first), storyIdentity(alternate));
  for (const change of [{assetId: 'b'}, {offset: .25}, {frames: 193}, {styleId: 'collage'}, {ratio: 'portrait'}]) {
    assert.equal(readStoryDirection(draft, storySource({...project, ...change}, lyrics), lyrics.length, 8), null);
  }
  assert.notEqual(storySource(project, [[1, 2, '新的歌词']]), source);
  assert.notEqual(storySource(project, [[1, 2.5, lyrics[0][2]]]), source);
  assert.equal(readStoryDirection(draft, source, 0, 8), null);

  const transit = {...draft, candidates: [
    ...draft.candidates, {...candidate, mode: 'landscape', setting: '夜归公交后排', locations: ['站台'], cast: []},
  ], selectedId: 'landscape'};
  const screened = readStoryDirection(transit, source, lyrics.length, 8, undefined, {lyrics, brief: ''});
  assert.equal(screened.selectedId, 'object');
  assert.ok(!screened.candidates.some(item => item.id === 'landscape'));
  const explicit = readStoryDirection(transit, source, lyrics.length, 8, undefined, {lyrics, brief: '在公交车上拍'});
  assert.equal(explicit.selectedId, 'landscape');
});

test('the featured person in the lyrics cannot disappear from the cast or the shots', () => {
  const lyrics = [[0, 1, '那个女孩'], [1, 2, '留着长长的']];
  const common = {title: '日记', setting: '阳光下的布店', premise: '叙述者看见白布', turn: '衣服掠过', ending: '折好一匹布',
    motif: '白布', evidence: [{line: 1, reason: '想起女孩'}]};
  const object = {...common, mode: 'object', cast: []};
  const girl = {...common, mode: 'solo', cast: [{name: '女孩', role: 'featured', look: 'long', presence: 'memory'}]};
  const options = {source: 'test', candidates: [object, girl], selectedId: 'object'};
  const result = readStoryDirection(options, 'test', 2, 2, undefined, {lyrics, brief: ''});
  assert.equal(result.selectedId, 'solo');
  assert.equal(result.candidates[0].cast[0].look, 'long');
  assert.equal(featuredShots([{visual: {onScreen: ['lead']}}, {visual: {onScreen: []}}], result.candidates[0]), false);
  assert.equal(featuredShots([{visual: {onScreen: ['lead']}}, {visual: {onScreen: ['lead']}}], result.candidates[0]), true);
  assert.equal(castFocus(lyrics, '这段只拍物件'), null);
});

test('visual plans specify readable layers and reveal different information in each shot', () => {
  const first = {scale: 'wide', focus: '纸灯', near: '檐角', middle: '灯下伸手的人', far: '小巷出口', light: '暖光照到纸边', reveal: '人物伸手接灯'};
  assert.equal(frameDesign({...first, near: ''}), null);
  assert.equal(hasSceneDesign([{visual: first}, {visual: first}]), false);
  assert.equal(hasSceneDesign([{visual: first}, {visual: {...first, reveal: '纸灯落在掌心'}}]), false);
  assert.equal(hasSceneDesign([{visual: first}, {visual: {...first, scale: 'detail', reveal: '纸灯落在掌心'}}]), true);
  assert.equal(hasSceneDesign([{visual: first}, {visual: {...first, reveal: '纸灯落在掌心'}}], true), true);
  const storyboard = [
    {visual: {...first, angle: 'profile'}},
    {visual: {...first, angle: 'profile', scale: 'detail', reveal: '看见灯芯'}},
    {visual: {...first, angle: 'profile', scale: 'medium', reveal: '人物提着灯走进巷子'}},
  ];
  assert.equal(hasCameraPlan(storyboard), false);
  assert.equal(hasCameraPlan(storyboard, true), true);
  storyboard[1].visual.angle = 'overhead';
  assert.equal(hasCameraPlan(storyboard), true);
});

test('brightness correction detects a dark scene even with a bright accent', () => {
  const gray = shades => Uint8ClampedArray.from(shades.flatMap(y => [y, y, y, 255]));
  const dark = gray([38, 41, 52, 56, 72, 235]);
  const amount = neededLight(sceneExposure(dark));
  const tone = sceneTone(dark);
  const corrected = dark.map((value, i) => {
    if (i % 4 === 3) return value;
    const middle = value + tone.screen * value * (1 - value / 255);
    return middle + tone.offset * (255 - middle);
  });
  assert.ok(amount > .4);
  assert.ok(neededLight(sceneExposure(corrected)) < .01);
  assert.equal(neededLight(sceneExposure(gray([112, 162, 179, 183, 232, 246]))), 0);
  assert.equal(sceneTone(gray([0, 126, 132, 142, 167, 245])).offset, 0);
  assert.equal(lightingIssues([0, amount])[0].shot, 2);
});

test('walk keeps a planted foot and does not drag it during stance', () => {
  globalThis.window = {};
  figureMotionRuntime();
  storyFiguresRuntime('crayon', []);
  const {pose} = window.StoryFigures;
  for (const toX of [15, 50, 170, 320, 700, -200, -680]) {
    const start = pose({x: 0, y: 180, action: 'walk', toX, u: 0});
    const finish = pose({x: 0, y: 180, action: 'walk', toX, u: 1});
    assert.equal(finish.facing, Math.sign(toX));
    finish.feet.forEach(([x, y], foot) => {
      assert.ok(Math.abs(x - start.feet[foot][0] - toX) < .0001);
      assert.ok(Math.abs(y - 180) < .0001);
    });
    let previous;
    for (let i = 0; i <= 1500; i++) {
      const {feet} = pose({x: 0, y: 180, action: 'walk', toX, u: i / 1500});
      assert.ok(feet.some(([, y]) => Math.abs(y - 180) < .0001));
      if (previous) feet.forEach(([x, y], foot) => {
        if (Math.abs(y - 180) < .0001 && Math.abs(previous[foot][1] - 180) < .0001) {
          assert.ok(Math.abs(x - previous[foot][0]) < .0001);
        }
      });
      previous = feet;
    }
  }
});

test('pickup and release share the contact position and respect arm reach', () => {
  globalThis.window = {};
  figureMotionRuntime();
  storyFiguresRuntime('collage', []);
  const {pose} = window.StoryFigures;
  const options = {x: 140, y: 180, target: [184, 169]};
  for (const action of ['pickup', 'release']) {
    const contact = pose({...options, action, u: .56});
    assert.ok(contact.reached);
    assert.ok(Math.hypot(contact.hand[0] - 184, contact.hand[1] - 169) < .001);
    assert.equal(contact.attached, action === 'pickup');
    assert.deepEqual(pose({...options, action, u: .72}).hand, contact.hand);
  }
  assert.equal(pose({...options, target: [300, 170], action: 'pickup', u: .8}).attached, false);
  assert.equal(pose({...options, action: 'walk', u: .8, toX: 240, carrying: true}).attached, true);
});
