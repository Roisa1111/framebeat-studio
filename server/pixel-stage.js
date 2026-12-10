export const pixelArtDirection = `
像素画按《music-mv》原版的 320×180 整像素、团簇塑形、硬边和局部抖动做。人物用清楚的头与身体轮廓、紧凑短腿、可辨认的脸和服色。角色在画面左右走动不等于表演。为同一首歌安排一个具体的观察与行动，分别用远景交代环境、中近景读表情、道具特写讲清结果。
每镜先画远中近三个有深浅变化的平面，再确定唯一焦点和主光来源。远景用大块、低对比的压缩色阶；中景可见地面、门窗或植被的结构；人物和关键物体使用清亮中间色、受光面和选择性深边。像素只在形状转折、材质或反光处聚成簇。远处的天空可以冷，近处的脸和手依然要读得清。白天可用晴蓝、青绿、奶油暖白与少量珊瑚橘，夜景可用蓝紫深色、青蓝中间色与明确来源的蜜金灯光，其他歌词按情绪和场景决定。全段至少一个动作前后的视觉对照，例如物件打开露出新色，或角色走进光面后看清神情。让画面用真实地点结构讲故事，避免一条水平线切穿主体和连续两镜套同一个背景。用斜切的近景、遮挡或透视线把视线带到行动点，容纳脸、手和道具的关系。分色的底只铺空气和大气透视，在其上画有明显轮廓的环境材质、局部光源和人物实际踩踏的面。花等关键物件即使很小，也要留出清楚的轮廓和底色对比。背景和动作按这首歌词选取，忧伤也可以发生在明亮时刻。
`;

export const pixelStageContract = `
PixelStage 随网页渲染器提供，可在 ready 或 draw 中真实调用。PixelStage.ramp(g,x,y,w,h,[顶色,...,底色]) 绘制分色远景，只在色阶交界做短过渡。PixelStage.light(g,{x,y,rx,ry,colors:[外沿色,中间色,核心色]}) 画整数网格局部光池，先画中远景再叠角色与遮挡，colors 根据现场主光挑选。只有实际有水或镜面时才用 PixelStage.reflection(g,{x,y,width,depth,colors:[近光色,深处色],phase})。用该工具落实一个有视觉作用的光色层，仍要自己细画地点、天气和道具。最后关闭 imageSmoothingEnabled，以整像素画布一次放大。
`;

export function pixelStageRuntime() {
  const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const dither = (x, y) => (bayer[y & 3][x & 3] + .5) / 16;

  function ramp(g, x, y, width, height, colors) {
    const w = Math.round(width), h = Math.round(height);
    x = Math.round(x); y = Math.round(y);
    if (!colors.length || w < 1 || h < 1) return;
    g.save();
    for (let row = 0; row < h; row++) {
      const level = (row + .5) * colors.length / h;
      const band = Math.floor(level);
      g.fillStyle = colors[band];
      g.fillRect(x, y + row, w, 1);
      const distance = band + 1 - level;
      if (band === colors.length - 1 || distance >= .20) continue;
      g.fillStyle = colors[band + 1];
      for (let col = 0; col < w; col++) {
        if (dither(col, row) < (1 - distance / .20) * .8) g.fillRect(x + col, y + row, 1, 1);
      }
    }
    g.restore();
  }

  function light(g, {x, y, rx, ry, colors}) {
    if (![x, y, rx, ry].every(Number.isFinite)) throw Error('PixelStage.light 的灯光中心和半径需要有效画布坐标');
    x = Math.round(x); y = Math.round(y);
    rx = Math.round(rx); ry = Math.round(ry);
    if (rx < 1 || ry < 1 || !colors.length) return;
    g.save();
    for (let row = -ry + 1; row < ry; row++) for (let col = -rx + 1; col < rx; col++) {
      const falloff = 1 - Math.hypot(col / rx, row / ry);
      if (falloff <= 0) continue;
      const level = falloff * colors.length - dither(x + col, y + row) * .30;
      if (level < 0) continue;
      g.fillStyle = colors[Math.min(colors.length - 1, Math.floor(level))];
      g.fillRect(x + col, y + row, 1, 1);
    }
    g.restore();
  }

  function reflection(g, {x, y, width, depth, colors, phase = 0}) {
    if (width < 1 || depth < 1 || !colors.length) return;
    g.save();
    for (let row = 0; row < depth; row += 2 + row % 3) {
      const spread = row / depth, extent = Math.max(1, Math.round(width * (.23 + spread * .42)));
      const center = Math.round(x + Math.sin(phase * 1.6 + row * .44) * width * (.08 + .12 * spread));
      const start = center - Math.ceil(extent / 2);
      g.fillStyle = colors[Math.min(colors.length - 1, Math.floor(colors.length * spread))];
      g.fillRect(start, Math.round(y) + row, Math.max(1, Math.ceil(extent * .58)), 1);
      if (extent > 5) g.fillRect(start + Math.ceil(extent * .78), Math.round(y) + row, Math.ceil(extent * .22), 1);
    }
    g.restore();
  }

  window.PixelStage = {ramp, light, reflection};
}
