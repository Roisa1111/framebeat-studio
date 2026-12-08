# Framebeat Studio

把中文歌词的情绪转成镜头，再用同一条时间轴核对歌词、画格和原声。选一段音频和歌词，Agent 解读含义并设计动作、光色与分镜，最后由 music-mv 用代码逐帧渲染。

[在线工作台](https://dgu8891.lol/) · [在线 MV 样片](https://dgu8891.lol/?demo=1)

## 一分钟体验

本地安装只需 Node.js 22.13 或更新版本。

```sh
npm ci
npm start
```

《天龙八部之宿敌》完整版保存在[在线样片页](https://dgu8891.lol/?demo=1)。仓库随附可离线播放的《渡口灯市》演示素材。

1. 打开 [《渡口灯市》歌词分镜演示](http://127.0.0.1:4317/?demo=ferry)。
2. 先播放 8 秒样片，再点右侧两句歌词，比较近处船灯与远处灯市怎样接起来。
3. 可直接下载成片、音频和字幕。样片随仓库提供，启动本地页面即可播放。

[演示成片](public/demo/ferry.mp4) · [音频](public/demo/ferry.wav) · [SRT 时间轴](public/demo/ferry.srt) · [探索与返工记录](PROCESS.md)

《渡口灯市》采用配乐和手工标注的 SRT，用来展示分镜、画面与时间轴。配乐包含以下 CC0 音源的片段及重新编排。示范使用 [Win-Hao/music-mv](https://github.com/Win-Hao/music-mv) 的浮世绘画法。

- [古筝单音 · nanliu_music](https://freesound.org/people/nanliu_music/sounds/847157/)
- [水岸环境音 · SoundsLikeYukon](https://freesound.org/people/SoundsLikeYukon/sounds/758708/)
- [长笛 · Versilian Studios VSCO 2 CE](https://versilian-studios.com/vsco-community/)

## 使用自己的歌曲

完整生成环境使用 Python 3.9 或更新版本，以及 Chrome、Edge 或 Chromium。

```sh
python3 -m venv .mv-venv
.mv-venv/bin/python -m pip install -r vendor/music-mv/requirements.txt
npm start
```

在[创作台](http://127.0.0.1:4317/?new=1)上传音频，选歌词范围或导入 SRT，点击「根据歌词描绘画面」。可在确认画面后预览、修改和导出。模型生成需要等待，样片可即时播放。

## 音源和渲染

上传网易云音乐 NCM 或兼容的 QQ 音乐 MFLAC、MGG、QMC 时，工作台会自动尝试解码。需要平台单独提供曲目密钥的新版文件，请改用可直接播放的同版本音频。在「素材 → 我的音频」可以把完整音频转为 320 kbps MP3 并下载。

「在线搜索」默认查询[音乐库](https://yinyueku.cn/)。在结果上点「使用」，可将能获取的音频加为当前选曲，试听、选段并制作预览。在线音源及试作视频在 24 小时内到期，可通过「本地上传」使用自有音频制作长期项目。「其他目录」提供可直接导入的 Wikimedia Commons 录音，导出后可下载署名文件。

「导演」默认按起始歌词和结束歌词选择画面范围，也可切换到「片段范围」，按分:秒输入起止点或使用整首。可在导演面板逐行粘贴歌词或导入 UTF-8 SRT。粘贴歌词时，字幕按所选片段均分时间。SRT 保留原时间轴。项目、上传和导出保存在本地忽略目录 `.mv-jobs/`。

## 自动识别歌词

在 Apple Silicon Mac 上，可使用本地 MLX Whisper 识别人声。

上传后并行查找参考歌词与在本机识别人声。华语歌曲用简繁歌名和歌手查询 LRCLIB，按歌手和时长核对版本。查询只发送歌曲名称和歌手。参考时间可用本机识别校准，无法校准时显示为参考时间。字幕和歌词编辑区统一为简体中文。

在「导演 → 歌词校对库」可导入自有或已获授权的 UTF-8 歌词资料。JSON 接受数组或带 `songs` 数组的对象，JSONL 每行一首；每首提供 `title`、`artist`、`lyrics`（换行字符串或数组），可提供秒为单位的 `duration` 区分版本。LRC 可使用 `[ti:歌名]`、`[ar:歌手]`，或命名为「歌手 - 歌名.lrc」。资料保存在本地 SQLite，简繁可匹配，校对只采用能与实际听写对齐的歌词。字幕保留音频识别时间，已校对的句子会标出来。需要直接采用文件里的时间轴时，可导入 SRT。

点击「根据歌词描绘画面」会直接用选中的歌词生成预览。Agent 会解析歌词、优化镜头，并用 music-mv 渲染画格。无需上传音频时，采用 SRT 的时间或用 12 秒预览均分歌词。有音频的预览确认后可继续生成 MV。

点击工作台顶部的「歌词分镜」可直达导演面板。Agent 通读歌词并结合所选画风的原版六格样片规划画面。「歌词画面方案」显示歌词含义、情绪转折、配色和具体动作。确认并生成后，可在「歌词画格」逐段查看真实画面。

歌词分镜完成后，Agent 会读取随项目打包的 [huashu-art-motion 导演资料](vendor/huashu-art-motion/SKILL.md)，再给出构图、运镜和角色动作优化稿。有歌词画格的项目也可在「导演」里优化现有分镜。工作台会保存独立的待确认稿，供用户和原分镜对照后确认生成 MV。

Agent 会对照官方画法与每镜开场、中段和切镜前的真实画格，检查材质、情绪配色、人物动作和衔接。发现具体问题时会尝试返修并复查。「制作记录」可查看原版示范、使用的 Skill 和样帧审查结果。

新项目使用 [Win-Hao/music-mv](https://github.com/Win-Hao/music-mv) 原生流程。服务读取完整 SKILL.md、对应画风的上游示例和制作参考，由模型编写此项目的 Canvas 场景。浏览器使用隔离画布预览同一份代码，草图与 MP4 则由上游逐帧渲染工具输出。浮世绘直接调用上游示例的和纸、木纹、色版和刻线函数。可用画幅为 16:9、9:16 和 4:3。
