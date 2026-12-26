# FrameRT 0.2 与 HyperFrames 的任务对照

参照 [hyperframes 0.10.74 的 npm README](https://www.npmjs.com/package/hyperframes/v/0.10.74) 列出的 16 个命令，以每项的主要用户任务为单位。9 项可完成主要任务，2 项有部分能力，5 项未提供。此口径不衡量完整参数、Studio 编辑器、插件、云服务或视觉与性能等价性。没有跑两套引擎的同机速度对照。FrameRT 使用 TSX 入口，现有 HTML/CSS 工程需迁移。

| 参考命令 | 覆盖 | 在 FrameRT 中验证与已知差异 |
|---|---|---|
| init | 可用 | init 生成可抽帧的 TSX 起步模板，使用当前 workspace |
| preview | 可用 | npm run studio 提供本机播放、暂停、定位、热更新。未提供可视化编排或后台会话管理 |
| audio | 部分 | 本地文件的 LUFS、真峰值、静音区间。未定位每个瞬态峰或按时间轴查询音效 |
| normalize-audio | 部分 | 给出带真峰值限制的增益建议，未自动改写项目 |
| render | 可用 | TSX 离线导出，支持批次和变量。没有后台任务管理或 HTML 输入 |
| share | 未提供 | 仅本地文件交付，无托管审片 |
| publish | 未提供 | 参考工具标注为旧版发布流程 |
| lint | 可用 | 检查逐帧几何、颜色、越界、资源引用，最多输出 100 条。未做文本碰撞分析或逐帧真实解码 |
| compositions | 可用 | 列出指定目录的 TSX 候选入口。使用 inspect 检查实际元数据 |
| benchmark | 可用 | npm run bench 支持场景参数，分开测绘制、编码及完整导出 |
| doctor | 可用 | 检查 FFmpeg、ffprobe、libx264 与真实 2×2 wgpu 帧读回 |
| browser | 未提供 | 离线渲染无 Chromium 依赖，不管理浏览器安装 |
| info | 可用 | 输出版本、系统、架构及 Node 版本 |
| docs | 可用 | 返回本地 README 全文 |
| upgrade | 未提供 | 通过 Git 与锁文件维护 |
| update | 未提供 | 没有自动更新 CLI 和技能包的命令 |

## 复现

从 [README](README.md) 的本地运行章节开始。npm test 包括像素、音频采样、视频定位、字幕、变量、批次及预览回归。npm run reel 验证 96 帧三种格式。npm run verify 验证 450 帧 1080p MP4 及两个同步点。硬件与上游集成条件见 [开放 Issues](https://github.com/notedit/FrameRT/issues)。

## 运行时核对

当前代码由 esbuild 打包 TSX，Node.js 执行帧函数，Rust 使用与 ThreeRT 对齐的 `wgpu 31` 创建共享设备与离屏目标。FFmpeg 负责素材解码、混音、BT.709 色彩转换与编码。预览页面只负责交互和显示。

- **ThreeRT（已原生集成）**：已固定接入 [ThreeRT](https://github.com/meshy-dev/ThreeRT/tree/7d5a8ed1ebefab6d7986550204d2d4bed346f0ba)（MIT）的 `threert-render` 路径追踪库与 `@threert/three/path` 同步层。通过 `@framert/core/threert` 的 `PathScene3D`，标准 `three` 场景可直接在共享 `wgpu 31` 设备上执行硬件光追（`live` 零拷贝模式与 `reference` 确定性离线模式），并与 FrameRT 2D HUD 同帧合成。
- **PocketJS（低优先级 / 可选）**：[PocketJS](https://github.com/pocket-nexus/pocketjs/tree/cc2d9b47ba9893191640c296d901d08551b863b9)（MIT）面向嵌入式与轻量 UI 运行时。由于 FrameRT 主线聚焦标准 Three.js 生态与 GPT Astra 3D+2D 工作流，保留 Node/esbuild 可直接兼容完整 npm 与 `three` 生态，因此放低 PocketJS 接入优先级，后续仅在需要单二进制 QuickJS 沙箱时按需评估。
