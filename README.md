# Framebeat Studio

### 让歌词成为镜头，让音乐拥有画面。

Framebeat Studio 是一个基于 AI Agent 的中文歌词分镜与音乐影像创作工作台。通过分析歌词的语义、情绪和叙事关系，将音乐转化为具有视觉风格、角色动作和镜头语言的动态影像。

[在线工作台](https://dgu8891.lol/) · [MV 成片展示](https://dgu8891.lol/?demo=1) · [GitHub](https://github.com/Roisa1111/framebeat-studio) · [探索记录](./PROCESS.md)

> 2026 NCUAIX · AI Native 团队开放探索作品

## 项目宣传片

https://github.com/user-attachments/assets/290b9761-a32a-493b-8554-fb25fa018dd4

[下载 1080p 原片（MP4）](https://raw.githubusercontent.com/Roisa1111/framebeat-studio/main/docs/media/framebeat-studio-ncuaix-vibe.mp4)

## 01. 项目背景

音乐能够传递情绪，而影像能够让这种情绪变得更加具体。传统 MV 制作涉及分镜、动画、剪辑等多个环节，对于普通创作者而言具有较高的学习门槛。

本项目希望探索：**AI 能否真正理解中文歌词，并将其中的情绪、故事与意境转化为连贯的音乐影像？**

通过结合 AI Agent 与程序化动画渲染，Framebeat Studio 尝试降低从音乐构思到动态影像输出的门槛。

## 02. 一分钟体验

无需安装，打开 [在线工作台](https://dgu8891.lol/) 即可体验。

1. 打开 [MV 成片展示](https://dgu8891.lol/?demo=1)，观看《天龙八部之宿敌》音乐影像。
2. 体验《渡口灯市》歌词分镜案例，播放 8 秒样片，对照歌词与画面。
3. 查看歌词分镜、情绪分析与镜头方案，了解文字如何转化为动态影像。

已有演示素材无需等待 AI 重新生成。

## 03. 核心功能

| 模块 | 功能 |
|---|---|
| 音乐素材 | 上传、搜索、试听与片段选择 |
| 歌词处理 | 歌词识别、编辑、校对及 SRT 导入 |
| AI 歌词理解 | 分析语义、情绪和叙事关系 |
| 智能分镜 | 设计场景、构图、动作与镜头 |
| 视觉风格 | 浮世绘、蜡笔绘本、纸艺拼贴、像素艺术等 |
| AI 导演 | 优化镜头、角色动作与画面衔接 |
| 画面审查 | 检查实际渲染画格并尝试返修 |
| 预览与导出 | 查看时间轴，输出视频、音频与字幕 |

## 04. 创作流程

```mermaid
flowchart TD
    A[导入音乐与歌词] --> B[歌词与时间轴处理]
    B --> C[AI 歌词理解与情绪分析]
    C --> D[故事构思与分镜设计]
    D --> E[用户确认方案]
    E --> F[Agent 优化镜头与动作]
    F --> G[Canvas 场景生成]
    G --> H[画面渲染与审查]
    H --> I{画面是否满意}
    I -->|否| F
    I -->|是| J[视频预览与导出]
```

## 05. 项目设计特点

- **歌词驱动创作：** 将歌词的情绪与叙事关系应用于色彩、动作和场景设计。
- **程序化动画：** Agent 参与编写 Canvas 场景代码，再进行逐帧渲染，使动画可修改、可预览和可重复生成。
- **画面反馈机制：** 通过实际渲染画格检查构图、动作与画面衔接，并针对问题尝试返修。
- **人机协同：** 用户选择音乐片段、画风和叙事方向，并确认分镜方案。

## 06. 技术架构

| 方向 | 技术 |
|---|---|
| 前端 | React、Vite |
| 后端 | Node.js、Express |
| AI 辅助开发 | Codex |
| Agent 创作 | Skills、歌词分析、分镜规划与画面审查 |
| 动画生成 | Canvas、music-mv |
| 视频处理 | Python、FFmpeg |
| 歌词识别 | MLX Whisper（Apple Silicon Mac） |
| 本地数据 | SQLite |
| 容器配置 | Docker |

```text
framebeat-studio/
├── client/          # 前端工作台
├── server/          # 后端服务
├── shared/          # 公共模块
├── skills/          # AI 创作技能
├── vendor/          # 第三方工具
├── video/           # 视频相关资源
├── public/          # 静态资源
├── docs/evidence/   # 探索与验证材料
├── test/            # 测试
├── Dockerfile       # 容器配置
├── README.md
└── PROCESS.md
```

## 07. 本地运行

基础环境需要 Node.js 22.13 或更新版本。

```bash
git clone https://github.com/Roisa1111/framebeat-studio.git
cd framebeat-studio
npm ci
npm start
```

启动后，根据终端提示访问工作台，可体验仓库自带的《渡口灯市》演示素材。

完整视频生成环境还需要 Python 3.9 或更新版本以及 Chrome、Edge 或 Chromium。

```bash
python3 -m venv .mv-venv
.mv-venv/bin/python -m pip install -r vendor/music-mv/requirements.txt
npm start
```

上述虚拟环境命令适用于 macOS/Linux。模型服务配置请参考 `.env.example`。

## 08. AI Native 探索

本项目也是一次对 AI Agent、音乐叙事、动画制作和程序化影像生成的跨领域探索。重点关注歌词情绪如何转化为配色、角色动作如何变得自然、如何利用真实画格发现问题，以及如何将调整方法迁移到新的歌曲和画风中。

真实的 AI 工具使用、提示词、人工反馈和返修对比，详见 [PROCESS.md](./PROCESS.md)。

## 09. 当前进展与后续方向

项目已提供在线工作台、音乐影像样片、歌词分镜及视频生成流程。复杂人物动作、跨镜头一致性、歌词自动对齐和生成效率仍有优化空间。

后续方向包括改善动作表现、优化节奏与镜头配合、缩短生成时间，并验证更多音乐类型和视觉风格。

## 10. 致谢与素材说明

感谢 [music-mv](https://github.com/Win-Hao/music-mv) 及 React、Vite、FFmpeg、MLX Whisper 等工具与项目。开发过程中使用 Codex 辅助探索与实现。

《渡口灯市》采用手工标注 SRT 和重新编排的 CC0 配乐片段，音源包括：

- [nanliu_music — 古筝单音](https://freesound.org/)
- [SoundsLikeYukon — 水岸环境音](https://freesound.org/)
- [Versilian Studios VSCO 2 CE — 长笛](https://versilian-studios.com/)

音乐、歌词和其他素材的使用应遵循相应授权要求。已有样片与生成能力的验证记录见 PROCESS.md。

---

**Framebeat Studio · From Lyrics to Frames.**

从歌词到画面，从音乐到故事。
