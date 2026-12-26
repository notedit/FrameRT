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

当前代码由 esbuild 打包 TSX，Node.js 执行帧函数，Rust 用 wgpu 0.19 创建离屏目标。FFmpeg 解码素材、混音及编码。预览页面只负责交互和显示。混合示例已使用 @threert/scene 的场景树、相机和几何数据，通过 FrameRT 自有 wgpu 通道绘制。PocketJS 和 ThreeRT 原生渲染后端仍待接入。

- [PocketJS](https://github.com/pocket-nexus/pocketjs/tree/cc2d9b47ba9893191640c296d901d08551b863b9) 为 MIT 许可的 UI 运行时。[pocket-guest-rquickjs 0.18.0](https://docs.rs/pocket-guest-rquickjs/0.18.0/pocket_guest_rquickjs/) 提供 RquickjsGuest 和 Guest 生命周期，最低 Rust 1.93。FrameRT 当前测试工具链为 1.88。接入实验需在隔离工具链上验证帧函数绑定、超时和顺序一致性，见 [#8](https://github.com/notedit/FrameRT/issues/8)。
- [ThreeRT](https://github.com/meshy-dev/ThreeRT/tree/7d5a8ed1ebefab6d7986550204d2d4bed346f0ba) 为 MIT 许可的原生运行时。其 README 链接上述 PocketJS。@threert/scene 0.2.1 提供场景 API。[GPU 层](https://github.com/meshy-dev/ThreeRT/blob/7d5a8ed1ebefab6d7986550204d2d4bed346f0ba/gpu/README.md) 要求共同使用的资源属于同一设备，上游主线采用 wgpu 31，与 FrameRT 当前版本的 Rust 纹理类型不兼容。需先验证统一设备、队列和离屏纹理生命周期，见 [#9](https://github.com/notedit/FrameRT/issues/9)。
