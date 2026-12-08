export const brightSceneDirection = `
整支 MV 采用明亮、清透的用色。用光源和大面积亮中间色建立明度，突出人物和主要道具。深色集中在轮廓、投影和局部对比。即使歌词低落、下雨或发生在夜里，仍用可见的天光、窗光、灯面、反射或明亮纸底照清人物与环境。纸艺、水墨和黑白风格沿用各自材质，在纸白、浅墨和局部深形之间形成层次。保留肤色、色彩区分和亮部细节。输出画面时以此明度约束为准。
`;

const medianTarget = .60;
const shadowTarget = .35;

// Probe encoded luma on a small render so the result reflects the scene color before subtitles.
export function sceneExposure(rgba) {
  const bins = new Uint32Array(256);
  let count = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    bins[Math.round(.2126 * rgba[i] + .7152 * rgba[i + 1] + .0722 * rgba[i + 2])]++;
    count++;
  }
  if (!count) return {median: 0, lower: 0};
  const quantile = fraction => {
    let position = Math.ceil(count * fraction);
    for (let i = 0; i <= 255; i++) {
      position -= bins[i];
      if (position <= 0) return i / 255;
    }
    return 1;
  };
  return {median: quantile(.5), lower: quantile(.25)};
}

export function neededLight({median, lower}) {
  const lift = (value, target) => value < target ? (target - value) / (1 - value) : 0;
  return Math.ceil(1000 * Math.max(lift(median, medianTarget), lift(lower, shadowTarget))) / 1000;
}

export function sceneTone(rgba, exposure = sceneExposure(rgba)) {
  if (!neededLight(exposure)) return null;
  const afterScreen = strength => sceneExposure(rgba.map((value, index) =>
    index % 4 === 3 ? value : value + strength * value * (1 - value / 255)));
  const offset = neededLight(afterScreen(1));
  if (offset) return {screen: 1, offset};
  let low = 0, high = 1;
  for (let i = 0; i < 8; i++) {
    const middle = (low + high) / 2;
    if (neededLight(afterScreen(middle))) low = middle;
    else high = middle;
  }
  return {screen: high, offset: 0};
}

export function lightingIssues(lift) {
  return lift.flatMap((amount, i) => amount >= .07 ? [{
    shot: i + 1, category: 'lighting',
    problem: '无字幕画格整体偏暗，主体或环境的亮面面积不足。',
    fix: '扩大明亮中间色和可见光源的范围，提亮人物、物件与背景，深色保留在轮廓和局部投影。',
  }] : []);
}
