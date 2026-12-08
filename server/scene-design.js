// Technique references: Pixpil's Eastward and Studio AKA's Lost and Found.
// Reference images and the upstream examples describe rendering, never the story.
export const sceneCraft = `
场景美术分三层。前景是一件有轮廓的遮挡物或贴近镜头的实物，中景是辨得出在做什么的主角，远景用两三种大形状、空气色和空间线索交代地点。特写可缩成物件边缘、读得懂的主体、一个背景虚形。取景服务动作，画面丰富来自各层的功能和节奏。
每镜只设一个第一眼焦点。先做干净的大色块与轮廓，再画少量叙事细节。缩成 320 像素宽，盖住歌词字和色彩后仍要辨认主角的形状和动作。物件画出它一眼能认的结构，例如衣领连到肩线、把手连到杯身、铰链相接。抽象留白也要先建立观众认识的形，再做省略。
借鉴 Eastward 的环境遮挡、独立灯源和像素材质分配，用近景遮挡、远层的大色块和小片暖光做深度。排线、网点和像素抖动只跟随特定材质或光边。五官、手和关键物件轮廓留干净色面。同一纹理不要盖满远近与主体。
参考 Lost and Found 的空间交代与情绪留白。先让观众认识地点和主体，动作有触发和可见结果。连续镜头可以在一个地方，变景别、视角、前中后层关系或物件状态。镜头连接沿共同的形状、动作或光色变化走。
`;

// Guard recurring set pieces against the actual lyrics and user-written directions.
const sets = [
  {name: '公共交通或站台', setting: /公交|巴士|公车|地铁|电车|列车|火车|车厢|候车|站台|候车亭|\b(?:bus|train|tram|subway)\b/i,
    anchor: /公交|巴士|公车|地铁|电车|列车|火车|车厢|车站|车票|车窗|车门|月台|站台|候车|末班车|上车|下车|到站|车程|\b(?:bus|train|tram|subway|station)\b/i},
  {name: '咖啡馆', setting: /咖啡[馆店]|咖啡吧|\bcaf[eé]\b/i, anchor: /咖啡|拿铁|卡布奇诺|咖啡馆|咖啡店|\b(?:coffee|caf[eé])\b/i},
  {name: '教室', setting: /教室|课桌|讲台|\bclassroom\b/i, anchor: /教室|课桌|讲台|黑板|课本|学校|上课|下课|放学|同桌|\b(?:school|classroom)\b/i},
];

export function unsupportedSettings(story, lyrics, userBrief) {
  const source = [userBrief, ...lyrics.map(([, , lyric]) => lyric)].join('\n');
  const setting = [story?.setting, ...(story?.locations || [])].join(' ');
  return sets.filter(set => set.setting.test(setting) && !set.anchor.test(source)).map(set => set.name);
}

const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const scales = ['wide', 'medium', 'detail'];
const angles = ['eye-level', 'profile', 'overhead', 'over-shoulder', 'low', 'through', 'reverse'];

export function frameDesign(value) {
  if (!scales.includes(value?.scale)) return null;
  const design = {scale: value.scale, focus: clean(value.focus, 52), near: clean(value.near, 55),
    middle: clean(value.middle, 65), far: clean(value.far, 55), light: clean(value.light, 52),
    reveal: clean(value.reveal, 70)};
  if (!Object.values(design).every(Boolean)) return null;
  const onScreen = Array.isArray(value.onScreen) ?
    [...new Set(value.onScreen.filter(id => id === 'lead' || id === 'partner'))] : undefined;
  return {...design, ...(angles.includes(value.angle) ? {angle: value.angle} : {}), ...(onScreen ? {onScreen} : {})};
}

export const frameSchema = {scale: 'wide|medium|detail', angle: angles.join('|'), focus: '缩略图也可辨认的唯一焦点',
  near: '近层遮挡或物件边缘', middle: '主体和它与物件的关系', far: '交代地点的一两个大形状或背景虚形',
  light: '光源位置与主体如何从背景中分离', reveal: '这镜新增的可见动作、信息或物件状态',
  onScreen: ['可辨认的人物 id，仅填 lead 或 partner，无人填空数组']};

export function hasSceneDesign(moments, singleView = false) {
  if (!moments?.length || moments.some(moment => !moment.visual)) return false;
  const designs = moments.map(moment => moment.visual);
  return (singleView || designs.length === 1 || new Set(designs.map(frame => frame.scale)).size >= 2) &&
    new Set(designs.map(frame => frame.reveal)).size === designs.length;
}

export function hasCameraPlan(moments, singleView) {
  if (!hasSceneDesign(moments, singleView)) return false;
  if (moments.some(moment => !moment.visual.angle)) return false;
  return singleView || moments.length < 3 || new Set(moments.map(moment => moment.visual.angle)).size >= 2;
}

export const fixedView = brief => /固定机位|同一机位|同一个机位|始终同一视角|全程平视|不(?:要|许)?换机位|不(?:要|许)?切镜|一镜到底|固定景别|全程特写/i.test(brief);
