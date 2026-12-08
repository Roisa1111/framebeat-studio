import fs from 'node:fs/promises';
import {frameDesign} from './scene-design.js';

export const lyricSkill = 'lyric-storyboard';
export const lyricInstructions = fs.readFile(new URL('../skills/lyric-storyboard/SKILL.md', import.meta.url), 'utf8');

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

// The editable brief is a direction cue. The structured board carries production details.
export function compactDirectorPrompt(value) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const characters = [...clean];
  if (characters.length <= 120) return clean;
  const clipped = characters.slice(0, 120).join('');
  const stop = Math.max(...['。', '！', '？', '；', '.', '!', '?'].map(mark => clipped.lastIndexOf(mark)));
  return (stop >= 55 ? clipped.slice(0, stop + 1) : clipped).trimEnd();
}

export function lyricStoryboard(value, cues) {
  if (!Array.isArray(value?.moments)) return null;
  const moments = [];
  for (const item of value.moments.slice(0, 8)) {
    const {firstCue, lastCue} = item || {};
    if (!Number.isInteger(firstCue) || !Number.isInteger(lastCue) || firstCue < 1 || lastCue < firstCue ||
        (cues && lastCue > cues.length)) continue;
    const title = text(item.title, 28), action = text(item.action, 180);
    if (!title || !action) continue;
    const colors = Array.isArray(item.colors) ? item.colors.filter(color => typeof color === 'string' &&
      /^#[\da-f]{6}$/i.test(color)).slice(0, 4) : [];
    const colorDirection = text(item.colorDirection, 160);
    const interpretation = text(item.interpretation, 140);
    const trigger = text(item.acting?.trigger, 130), gesture = text(item.acting?.gesture, 130), settle = text(item.acting?.settle, 130);
    const peak = typeof item.acting?.peak === 'number' && Number.isFinite(item.acting.peak)
      ? Math.max(0, Math.min(1, item.acting.peak)) : .58;
    const visual = frameDesign(item.visual);
    moments.push({firstCue, lastCue, title, action, emotion: text(item.emotion, 50), image: text(item.image, 75),
      shot: text(item.shot, 95), transition: text(item.transition, 115),
      ...(interpretation ? {interpretation} : {}),
      ...(trigger && gesture && settle ? {acting: {trigger, gesture, settle, peak}} : {}),
      ...(colors.length ? {colors} : {}),
      ...(colorDirection ? {colorDirection} : {}),
      ...(visual ? {visual} : {}),
      ...(item.composition ? {composition: text(item.composition, 180)} : {}),
      ...(item.camera ? {camera: text(item.camera, 180)} : {}),
      ...(item.performance ? {performance: text(item.performance, 210)} : {}),
      ...(cues ? {from: cues[firstCue - 1][0], to: Math.max(...cues.slice(firstCue - 1, lastCue).map(cue => cue[1]))} : {})});
  }
  if (!moments.length) return null;
  moments.sort((a, b) => a.firstCue - b.firstCue || a.lastCue - b.lastCue);
  const styleId = text(value.styleId, 24), styleTreatment = text(value.styleTreatment, 260);
  return {theme: text(value.theme, 140), continuity: text(value.continuity, 180),
    ...(/^[\da-f]{64}$/.test(value.sourceKey) ? {sourceKey: value.sourceKey} : {}),
    ...(/^[\da-f]{64}$/.test(value.storyKey) ? {storyKey: value.storyKey} : {}),
    ...(styleId ? {styleId} : {}), ...(styleTreatment ? {styleTreatment} : {}), moments};
}

export function hasLyricColorPlan(board, styleId, cueCount) {
  return Boolean(cueCount && board?.styleId === styleId && board.styleTreatment &&
    board.moments.at(-1)?.lastCue === cueCount &&
    (cueCount > 6 || board.moments.length === cueCount) &&
    board.moments.every((moment, index) => moment.firstCue === (board.moments[index - 1]?.lastCue ?? 0) + 1 &&
      moment.emotion && moment.interpretation && moment.colorDirection && moment.colors?.length));
}
