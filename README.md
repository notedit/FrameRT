# FrameRT · 0.2 开发预览

**Write TypeScript. Render Native.** 用 TypeScript / JSX 与标准 `three`（Three.js）描述逐帧画面，通过 **Rust + `wgpu 31` + ThreeRT 硬件路径追踪 + `cosmic-text` 排版** 离屏合成，由 FFmpeg 导出 BT.709 色彩管理的 PNG、MP4、WebM 或 GIF。全程无需浏览器，内置 **MCP Server** 与多帧 Contact Sheet 审片，专为开发者与 **GPT Astra** 等 AI Agent 视频生产闭环设计。参阅 [HyperFrames 任务对照](PARITY.md)。

## 本地运行

已在 macOS Apple Silicon（M1 Pro Metal `hwrt=true`、Node 23.5+、Rust 1.101）及 Linux x86_64（Node 24、Mesa llvmpipe / Vulkan）上验证。需 npm、Rust（1.100+）、可用的 wgpu 适配器和带 libx264、libvpx-vp9、libopus 的 FFmpeg / ffprobe。如通过 rustup 安装但 cargo 未进入 PATH，先执行 `source "$HOME/.cargo/env"`。

```bash
npm run setup:threert
npm ci
npm test
node cli.mjs inspect examples/astra-studio.tsx
node cli.mjs sheet examples/astra-studio.tsx --count 6 --cols 3 --out out/sheet.png
node cli.mjs frame examples/astra-studio.tsx --at 45 --vars '{"mode":"reference","spp":32}' --out out/frame-45.png
node cli.mjs render examples/astra-studio.tsx --out out/astra.mp4
```

`npm run setup:threert` 会将固定版本的 `meshy-dev/ThreeRT` 拉取到 `third_party/ThreeRT`。`npm test` 会执行类型检查、构建 Rust 渲染器并运行全部端到端测试；只构建可用 `npm run build`。输出目录须存在，文件名须未占用。CLI 在 stdout 返回 JSON，stderr 为设备与工具日志。无桌面 Linux 下若 Mesa 提示 `XDG_RUNTIME_DIR` 未设置，请配置当前用户独占、权限 `0700` 的运行时目录。

## ThreeRT 原生光追与 GPT Astra / MCP 工作流

FrameRT 已升级至 `wgpu 31` 并直接集成 `meshy-dev/ThreeRT` 的原生路径追踪库（`threert-render`），与 2D 合成器共享同一 `wgpu::Device` 和 `wgpu::Queue`。适合配合 **GPT Astra** 等具备 3D 程序化建模与多模态视觉自纠错能力的模型，直接用标准 `three` 编写 3D 场景并叠加 2D 动效 HUD 导出成片。

```sh
npm run astra
npm run studio -- examples/astra-studio.tsx
```

- **PathScene3D（`@framert/core/threert`）**：直接接收标准 `three` 的 `THREE.Scene`、`THREE.Camera`，支持 `MeshPhysicalMaterial`（玻璃折射 `transmission` / `ior`、清漆 `clearcoat`、金属粗糙度、自发光）、`RectAreaLight` / `DirectionalLight` / `PointLight` / `SpotLight`、`InstancedMesh`，以及无头 `PMREMGenerator` + `RoomEnvironment` 棚拍反射。
  - `mode="live"`（默认）：驱动 ThreeRT `LiveCore` 实时硬件光追 + 降噪 / MetalFX，并在同一 `wgpu` 设备上零拷贝 Blit 到 2D 合成器。
  - `mode="reference"`：调用 ThreeRT 无偏离线路径追踪积分器（支持任意 `spp` 与逐帧确定性胶片颗粒），乱序抽帧像素完全一致。
  - 几何与实例缓冲通过 base64 原始字节增量同步，静态网格仅首帧上传，后续帧仅传矩阵/灯光/相机变化。
- **Contact Sheet 抽帧审片（`sheet`）**：在单个渲染会话内一次性抽取多关键帧并拼成网格 PNG，同时在 stdout 返回每格对应的帧号、时间与行列坐标：

```sh
node cli.mjs sheet examples/astra-studio.tsx --count 6 --cols 3 --out out/sheet.png
node cli.mjs sheet examples/astra-studio.tsx --frames 0,30,60,89 --cols 2 --tile-width 480 --out out/cuts.png
```

- **BT.709 色彩管理与硬件编码**：`render` 导出 MP4 / WebM 时显式执行 RGB → BT.709 有限范围转换并写入标准色彩元数据；默认使用 `libx264`（确定性基线），亦可通过 `--encoder h264_videotoolbox`（Apple Silicon）或 `--encoder h264_nvenc` 启用硬件编码：

```sh
node cli.mjs render examples/astra-studio.tsx --encoder h264_videotoolbox --out out/astra.mp4
```

- **零依赖 stdio MCP Server**：内置 [mcp/server.mjs](mcp/server.mjs)（亦可运行 `npm run mcp`），暴露 `framert_inspect`、`framert_lint`（含 `TEXT_OVERLAP` 文本重叠警告）、`framert_sheet`（直接返回内联 `image/png` 与网格清单）、`framert_frame`（直接返回内联 `image/png`）、`framert_render`（附带 `ffprobe` 流验证）、`framert_compositions`、`framert_doctor` 与 `framert_docs`。在 GPT Astra / Codex / Claude Code / Cursor 中配置：

```json
{
  "mcpServers": {
    "framert": {
      "command": "node",
      "args": ["/path/to/FrameRT/mcp/server.mjs"]
    }
  }
}
```

## 编写场景

从 [示例](examples/intro.tsx) 或 [ThreeRT 光追示例](examples/astra-studio.tsx) 复制一个 TSX 到 `examples` 下。默认导出 `defineVideo`，`fps` 为分子分母对，`frame` 从 `0` 到 `frames - 1`，`time` 为秒。保持 `render` 纯函数以支持乱序定位。尺寸上限 4096×4096，MP4 要求宽高均为偶数。坐标从左上角起算，颜色用 `#RRGGBB`，背景默认为不透明黑色。`Rect` 支持位置、宽高、圆角和透明度，`Group` 支持嵌套平移和等比缩放，`Clip` 按整数像素裁切，`Fragment` 组织子节点。`tween` 支持 `linear` 和 `easeOutCubic`。

- `keyframes(frame, [[0, 0], [30, 1], [90, 0]])` 支持多段插值，帧号严格递增，区间外固定端点。
- 在 `defineVideo` 的 `images` 和 `fonts` 中声明 ID 到入口目录相对路径的映射。`inspect` 列出资源哈希。`Image` 按宽高拉伸 PNG/JPEG。
- `Text` 由 `cosmic-text` 驱动，支持 `align`（`"left" | "center" | "right"`）、`width` 自动换行（中英文混排 `Wrap::WordOrGlyph`）、`lineHeight`、JSX 多段插值、系统字体自动回退以及内置通用字体族（`"sans-serif"`、`"serif"`、`"monospace"`，省略 `font` 时默认 `"sans-serif"`）；`y` 为第一行基线。
- `Path` 使用 SVG `d` 字符串，`fill` 指定颜色，`filled` 控制内部填充，`strokeWidth` 为整数。路径与文字先在 CPU 栅格化，复用纹理，由 `wgpu` 合成。
- `audio` 数组支持多条 FFmpeg 可解码的本地音轨。`start` 为起始帧号，`gain` 为非负线性增益，重采样至 48 kHz 并按总时长补齐或裁剪。

## 从素材到批量交付

`npm run reel` 会构建并验证 [4 秒示例](examples/reel.tsx)。在 `out/reel-*` 查看字幕、转场的三个关键帧以及 H.264/AAC MP4、VP9/Opus WebM 和静音循环 GIF。示例中的 `scene.mp4` 由 `intro.tsx` 渲染并缩小至 768×432，音频为两处测试提示音。

- 在 `videos` 中声明本地素材。`Video` 的 `frame` 和 `offset` 均按合成帧率计数，二者之和决定源帧。请使用 `Sequence` 限定有效时段，越过片尾会报错。音轨单独在 `audio` 中声明。顺序播放复用解码流，向后定位或改变解码尺寸会从头重解码。
- `Sequence` 仅在 `[start, start+duration)` 调用子函数，传入局部帧。`Transition` 支持 `slide`、`wipe`。`parseCaptions` 读取标准 SRT 或 WebVTT 字符串，`captionsAt` 按给定帧号和帧率选取文本，重叠字幕以换行分隔。
- 每条音轨可设置 `start`、`offset`、`duration`、`fadeIn`、`fadeOut`（均为帧）和 `gain`。各轨线性叠加，需为峰值预留空间。`normalize-audio` 输出相对增益建议，保留原文件，使用时乘到目标音轨的 `gain` 上。
- 在 `variables` 声明字符串、数值或布尔默认值，`render` 从上下文读取同名只读属性。未知属性和错误类型会被拒绝。`quality` 支持 `draft`、`standard`、`high`，作用于 MP4 与 WebM。

```sh
node cli.mjs init my-video
node cli.mjs compositions my-video
node cli.mjs doctor
node cli.mjs info
node cli.mjs docs
node cli.mjs lint examples/reel.tsx
node cli.mjs audio examples/assets/sync.wav
node cli.mjs normalize-audio target.wav --reference reference.wav
node cli.mjs sheet examples/reel.tsx --count 4 --cols 2 --out out/reel-sheet.png
node cli.mjs render examples/reel.tsx --vars '{"title":"Studio"}' --quality draft --out out/demo.webm
node cli.mjs batch jobs.json
```

`jobs.json` 示例放在项目根目录，路径相对于清单。每项用独立进程顺序执行，单项失败后继续，最终 JSON 报告每项结果，任一失败时退出码为 1。只运行可信的 TSX 项目和清单。

```json
[
  {"entry":"examples/reel.tsx","out":"out/one.mp4"},
  {"entry":"examples/reel.tsx","out":"out/two.webm","vars":{"accent":"#81e3bc"}}
]
```

## 本地交互预览

运行 `npm run studio -- examples/astra-studio.tsx`（或任意示例 TSX），打开终端给出的本机地址。默认监听 `127.0.0.1`，端口可通过 `PORT` 设置。拖动时间条或用左右按钮逐帧检查。编辑入口、导入的模块或声明素材后自动重新加载，编译错误时保留上次有效场景。按 Ctrl+C 停止。

预览页面用浏览器显示 Rust 返回的 RGBA 帧。音轨由 FFmpeg 预混为 WAV，播放以音频为时钟，渲染较慢时可跳过显示帧。音频预览限 128 MiB，长片请使用离线预览（`npm run preview -- examples/product.tsx --at 120`）。

## 15 秒验收样例

运行 `npm run verify`。脚本从 [product.tsx](examples/product.tsx) 生成六张单帧 PNG 和 1080p MP4，写到唯一的 `out/product-*` 目录。成功需解码 450 帧，视频与音频时长误差小于一帧，4 秒、11 秒的同步提示音分别出现在对应切点。产品图来自 `intro.tsx` 第 45 帧。字体为 [OFL 子集](examples/assets/OFL.txt)。

## 本地性能测试与编码器探测

```sh
npm run bench -- 5
npm run encoders
```

在 `out/benchmark.json` 读取跑分结果。参数是 1–100 次重复运行，默认 5 次，可用第二个参数选择 TSX（如 `npm run bench -- 3 examples/reel.tsx`）。默认使用 [intro.tsx](examples/intro.tsx) 的 1280×720、90 帧固定动画，统计墙钟耗时中位数（编译不计时）：

| 字段 | 包含的工作 |
|---|---|
| adapter | 实际 wgpu 设备、后端和设备类型。llvmpipe 表示软件渲染 |
| render | 预生成帧包输入、Rust 初始化、绘制和读回，输出到空设备 |
| encode | 从临时文件读取同一组像素并通过 libx264 CRF 16 编码，丢弃封装输出 |
| endToEnd | TSX 打包、求值、传输、绘制、读回、软件编码与 MP4 写盘，并逐帧解码验证数量 |

`npm run encoders` 依次探测 libx264、NVENC、QSV、VA-API、VideoToolbox 和 AMF，核对 90 帧 720p 色条的 BT.709 有限范围标记。`render` 默认使用 libx264，也可通过 `--encoder h264_videotoolbox` 或 `--encoder h264_nvenc` 指定硬编；`bench` 固定使用 libx264。

## GSAP 与轻量栅格兼容通道

- **GSAP 实验**：[examples/gsap.tsx](examples/gsap.tsx) 在 Node 中创建 paused 时间线，手动调用 `totalTime` 并关闭自主 ticker（不含 DOM / CSSPlugin / ScrollTrigger）。GSAP 3.13.0 仅作为开发依赖由 npm 安装，分发前需核对其 [Standard License](https://gsap.com/standard-license/)。
- **轻量栅格 3D + 受限 HTML 子集**：运行 `npm run hybrid` 验证 [examples/hybrid.tsx](examples/hybrid.tsx)，通过 `@framert/core/hybrid` 暴露轻量深度测试 `Scene3D`（`@threert/scene` 0.2.1）与受限内联样式 `Html`（`htmlparser2`）兼容通道。高质量 3D 渲染请优先使用 `@framert/core/threert` 的 `PathScene3D`。

## 实现边界

- `cli.mjs` 使用 esbuild 打包，通过 Node 加载可信项目。项目具备当前进程权限，未提供沙箱，禁止直接运行不可信代码。
- `packages/core` 提供 JSX 与类型。Rust 渲染进程（`framert-render`）接收逐行 JSON，首行包含画布与资源表头部，随后每行是一帧有序图层数组，输出无填充 RGBA8 字节流。
- `src/main.rs` 使用 `wgpu 31` 实例化合成 2D 图层，`src/threert.rs` 在同一 `wgpu` 设备上驱动 ThreeRT 原生光追通道，`src/text.rs` 通过 `cosmic-text` 排版与缓存字形。MP4 / WebM 导出均启用 BT.709 色彩转换与标准元数据标记。
- PocketJS 集成当前已放低优先级（保留 Node / esbuild 以完整支持标准 Three.js 生态与 GPT Astra 工作流），详见 [运行时核对](PARITY.md#运行时核对) 与 [技术规划](技术规划.md)。
