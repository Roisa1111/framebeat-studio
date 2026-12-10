const style = (id, name, detail, palette, instruction, nativeRatio = '16:9') => ({
  id, name, detail, cover: '/style-reels/' + id + '.webp', reel: '/style-reels/' + id + '.mp4',
  palette, instruction, nativeRatio,
});

export const directions = [
  style('pixel', '像素游戏风', '像素精灵 · 抖动点阵',
    ['#272946', '#535f8a', '#529eae', '#a8d5cb', '#ec7768', '#ffc36c', '#fff1d4'], '整像素视差、紧凑的分帧人物、轮廓团簇和局部抖动。按歌词的情绪调整明亮中间色与主光色，各镜保留可读的脸和动作焦点。'),
  style('collage', '纸艺拼贴', '剪纸白边 · 定格动画',
    ['#2f3a57', '#afd6e5', '#448e87', '#e45d3f', '#f4c35a', '#fff9ee'], '晴蓝、青绿、番茄红、金黄与暖白纸形成明确的大色面。逐片剪裁并叠贴纸材，边缘露出白纸芯，阴影留在纸片下，动作按拍点定格。'),
  style('crayon', '蜡笔 / 水彩绘本', '蜡笔排线 · 透明水彩',
    ['#4B2F25', '#A3CDEB', '#62A05A', '#E04B3A', '#F6C22D', '#FBF6EA'], '透明水彩铺大面，干物用分层蜡笔排线。浅水彩和纸白托住鲜明干色，光色变化落在当下的动作上。'),
  style('diorama', '纸艺立体书', '卡纸景片 · 分层投影',
    ['#262938', '#4a6375', '#8d9d9b', '#cd8155', '#eee2be'], '故事在纸质舞台上展开。远近卡纸层有厚度、折痕、立起和投影。角色设计成适合剪刻的纸偶。'),
  style('ink-wash', '中国水墨', '宣纸飞白 · 一点朱红',
    ['#34342f', '#6b6d65', '#b8b5a5', '#a24634', '#eee7d6'], '留白与干湿墨笔为主，只用一处朱红。以手卷的方式展开景物，线条有浓淡飞白。'),
  style('shadow-puppet', '皮影戏', '灯后透光 · 镂刻皮偶',
    ['#39221a', '#98654c', '#7c845d', '#ba5738', '#f2c781'], '暖油灯透过刻花皮片，关节绕铆钉，操纵杆可见。物件的轮廓要像能用刀刻出来的皮影。'),
  style('ukiyoe', '浮世绘', '分色木版 · 靛蓝晕染',
    ['#243839', '#3b5f74', '#79978b', '#a84f3b', '#eee1c1'], '和纸上多色木版叠印，靛蓝晕染、纸白水纹、雕刻轮廓和斜刻雨线。画面用套色情绪变化组织。'),
  style('risograph', 'Risograph 孔版印刷', '半透明叠印 · 错版网点',
    ['#322742', '#60538f', '#d35475', '#e7af46', '#f1dfcc'], '二至三色透明印刷油墨，用套印错位、网穴点阵和交叠色形成画面。适合图形化的主体与轮廓。'),
  style('rubber-hose', '1930s 橡皮管卡通', '黑白胶片 · 摇摆弹性',
    ['#1d1c1a', '#55514a', '#8b8478', '#c1b7a3', '#f1e9d7'], '黑白胶片光圈和颗粒、派眼与软管四肢。让角色和道具都能随重拍弹性伸缩。', '4:3'),
  style('one-line', '一笔画', '单一连续线 · 留白',
    ['#35312b', '#686057', '#a69b88', '#6a5440', '#f3ead9'], '用一根连续等粗的线串联主体与场景，单色留白。用线的弧长与变形承接动作，避免实心体块。'),
];

export const defaultDirection = 'ukiyoe';

const previousDirections = {
  nocturne: '午夜幻境', ink: '山水留白', ember: '琥珀余温', neon: '霓虹回声',
};
export const directionName = id => directions.find(item => item.id === id)?.name || previousDirections[id] || '';

export const motions = {
  push: '缓慢推进', pull: '缓慢拉远', left: '向左平移', right: '向右平移', still: '固定镜头',
};

export const settings = {
  landscape: {label: '16:9', width: 1280, height: 720},
  portrait: {label: '9:16', width: 720, height: 1280},
  classic: {label: '4:3', width: 960, height: 720},
};

export const motifs = ['mountains', 'arch', 'city', 'water', 'eclipse', 'forest'];
export const subjects = ['traveler', 'bird', 'boat', 'none'];
