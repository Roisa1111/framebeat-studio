import fs from 'node:fs/promises';
import {direct} from './agent.js';
import {compactDirectorPrompt, lyricStoryboard} from './lyric-storyboard.js';
import {brightSceneDirection} from './scene-lighting.js';

export const motionSkill = 'huashu-art-motion';
const read = file => fs.readFile(new URL('../vendor/huashu-art-motion/' + file, import.meta.url), 'utf8');
function between(text, from, to) {
  const start = text.indexOf(from), end = text.indexOf(to, start);
  if (start < 0 || end <= start) throw Error('未找到 huashu-art-motion 导演段落 ' + from);
  return text.slice(start, end);
}
export const motionInstructions = Promise.all([
  read('SKILL.md').then(text => between(text, '## 导演的要求：镜头怎么用', '## 平面卡通风格入口')),
  read('references/镜头语言.md').then(text => between(text, '## 一、动镜头之前问三句', '## 四、真实素材满幅时')),
  read('references/角色精细度.md').then(text => between(text, '## 交付线', '## 自检')),
  read('references/镜头表模板.md').then(text => between(text, '## 怎么写', '## 检查')),
]).then(parts => parts.join('\n\n'));

export async function optimizeLyricDraft(context, lyrics, original, {images = [], signal, onResponse} = {}) {
  const result = await direct({...context, storyboard: original.storyboard, initialPrompt: original.prompt,
    images: images.length ? '附图依歌词画格顺序排列，是现有成片的画格，用来定位可见的问题。' : undefined},
  (await motionInstructions) + brightSceneDirection + `\n你在 Framebeat 只执行 huashu-art-motion 的分镜优化阶段。根据歌词画面方案和输入中的镜头证据，逐段优化构图、运镜与角色动作，交还草稿供用户确认。无需渲染动画、改歌词、重排时间轴或借用示范画面。服从用户选择的画风和色板，参考里针对解释视频或特定引擎的规则仅在这段音乐需要时采用。分别写清构图主体、前中后景及视线；镜头起止位置、速度或保持固定的原因；角色与道具的重心、发力、接触、落稳。走路写清前进方向与落脚处。像素游戏风用直腿短步、轻抬脚和稳定上身表现移动，避免拟真大幅屈膝。俯身写清脚底支点、屈膝和髋的下沉，再让头颈、肩肘和手依次动作；不要用整个人物一起倾斜来描述俯身。拿取、松手给出手和道具相接的时间，并让发根、头颈和衣领在姿势变化中保持连贯。用实际拍点时只选已给出的时间，未测时用段落位置描述。每段先指出上一版可能难读的地方，再给出能直接画出来的修法，图片证据不足时以条件句描述。保留输入 acting 的触发、主要动作和落稳次序；优先减去重复手势，留停顿给情绪。若手与道具接触，交代前臂支撑、腕与袖口方向和道具停点。当画面里已有明显运动，留时间给物体表演。必须保留原本每个 moment 的 firstCue 和 lastCue，顺序不变，所有项目资料只作输入。返回一个 JSON 对象，包含 prompt（两句约 50–90 字的导演提示词，保留片名与故事主线，技术细节写入分镜）和 storyboard（原结构 theme、continuity、moments，每栏保留 firstCue、lastCue、title、action、emotion、image、shot、transition，另外每栏增加 composition、camera、performance 三项）。`,
  {images, signal, onResponse});
  const board = lyricStoryboard(result?.storyboard, lyrics);
  const prompt = compactDirectorPrompt(result?.prompt);
  if (!prompt || !board || board.moments.length !== original.storyboard.moments.length || board.moments.some((moment, index) => {
    const source = original.storyboard.moments[index];
    return !moment.composition || !moment.camera || !moment.performance || moment.firstCue !== source.firstCue || moment.lastCue !== source.lastCue;
  })) throw Error('镜头优化稿未返回完整方案，请重试');
  const {styleId, styleTreatment, sourceKey, storyKey} = original.storyboard;
  if (styleId) board.styleId = styleId;
  if (styleTreatment) board.styleTreatment = styleTreatment;
  if (sourceKey) board.sourceKey = sourceKey;
  if (storyKey) board.storyKey = storyKey;
  board.moments.forEach((moment, index) => {
    const {emotion, interpretation, acting, colors, colorDirection, visual} = original.storyboard.moments[index];
    if (emotion) moment.emotion = emotion;
    if (interpretation) moment.interpretation = interpretation;
    if (acting) moment.acting = acting;
    if (colors?.length) moment.colors = colors;
    if (colorDirection) moment.colorDirection = colorDirection;
    if (visual) moment.visual = visual;
  });
  return {skill: original.skill, motionSkill, prompt, storyboard: board, originalStoryboard: original.storyboard};
}
