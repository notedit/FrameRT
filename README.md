# FrameRT · 0.2 开发预览

用 TypeScript / JSX 描述逐帧画面，Rust + wgpu 离屏绘制，FFmpeg 导出 PNG、MP4、WebM 或 GIF。离线渲染无需浏览器。参阅 [HyperFrames 任务对照](PARITY.md)。

## 本地运行

已在 Linux x86_64、Node 24、Rust 1.88、Mesa llvmpipe 上验证。需 npm、Cargo、可用的 wgpu 适配器和带 libx264、libvpx-vp9、libopus 的 FFmpeg / ffprobe。如通过 rustup 安装但 cargo 未进入 PATH，在 bash 中先执行 `source "$HOME/.cargo/env"`。

```bash
npm ci
npm test
node cli.mjs inspect examples/intro.tsx
node cli.mjs frame examples/intro.tsx --at 45 --out out/sample.png
node cli.mjs render examples/intro.tsx --out out/sample.mp4
```

npm test 会执行类型检查、构建 Rust 调试版并运行端到端测试。只构建可用 npm run build。输出目录须存在，文件名须未占用。命令在 stdout 返回 JSON，stderr 为设备与工具日志。无桌面 Linux 下若 Mesa 提示 XDG_RUNTIME_DIR 未设置，请配置当前用户独占、权限 0700 的运行时目录。

## 本地性能测试

解压源码，在项目根目录安装 Node 24、Rust stable（实测 1.88）、系统编译工具链、FFmpeg 和 ffprobe。检查 FFmpeg 是否启用 libx264。确保系统支持 wgpu 的图形后端，预留约 3 GB 空间。首次编译可能需要数分钟。下列命令从空目录解压后即可执行。

```sh
npm ci
npm run bench -- 5
```

在 out/benchmark.json 读取结果。参数是 1–100 次重复运行，默认 5 次。可用第二个参数选择 TSX（如 `npm run bench -- 3 examples/reel.tsx`），原始像素超过 4 GiB 时请缩短场景。默认使用 [intro.tsx](examples/intro.tsx) 的 1280×720、90 帧固定动画，预生成一次约 316 MiB 的临时 RGBA 文件，结束后清理。每次运行另起进程，统计墙钟耗时中位数，编译不计时。

| 字段 | 包含的工作 |
|---|---|
| adapter | 实际 wgpu 设备、后端和设备类型。llvmpipe 表示软件渲染 |
| render | 预生成帧包输入、Rust 初始化、绘制和读回，输出到空设备 |
| encode | 从临时文件读取同一组像素并通过 libx264 CRF 16 编码，丢弃封装输出 |
| endToEnd | TSX 打包、求值、传输、绘制、读回、软件编码与 MP4 写盘。计时后逐帧解码验证数量 |

三项计时独立，流水线可重叠，不能直接相加。FPS 为总帧数除以中位耗时，区别于视频播放帧率。测试时关闭其他重负载并记录电源模式、显卡驱动与散热条件。测试脚本使用默认 Cargo target 目录。

## 15 秒验收样例

运行 `npm run verify`。脚本从 [product.tsx](examples/product.tsx) 生成六张单帧 PNG 和 1080p MP4，写到唯一的 out/product-* 目录。成功需解码 450 帧，视频与音频时长误差小于一帧，4 秒、11 秒的同步提示音分别出现在对应切点。产品图来自 intro.tsx 第 45 帧。字体为 [OFL 子集](examples/assets/OFL.txt)，仅含演示字符。

## 编写场景

从 [示例](examples/intro.tsx) 复制一个 TSX 到 examples 下。默认导出 defineVideo，fps 为分子分母对，frame 从 0 到 frames−1，time 为秒。保持 render 纯函数以支持乱序定位。尺寸上限 4096×4096，MP4 要求宽高均为偶数。坐标从左上角起算，颜色用 #RRGGBB，背景默认为不透明黑色。Rect 支持位置、宽高、圆角和透明度，Group 支持嵌套平移和等比缩放，Clip 按整数像素裁切，Fragment 组织子节点。tween 支持 linear 和 easeOutCubic。

- keyframes(frame, [[0, 0], [30, 1], [90, 0]]) 支持多段插值，帧号严格递增，区间外固定端点。
- 在 defineVideo 的 images 和 fonts 中声明 ID 到入口目录相对路径的映射。inspect 列出资源哈希。Image 按宽高拉伸 PNG/JPEG。Text 的 y 为第一行基线，size 为整数，使用显式换行。当前逐字形排版，不含自动换行、字体回退和复杂文字塑形。
- Path 使用 SVG d 字符串，fill 指定颜色，filled 控制内部填充，strokeWidth 为整数。路径与文字先在 CPU 栅格化，复用纹理，由 wgpu 合成。
- audio 数组支持多条 FFmpeg 可解码的本地音轨。start 为起始帧号，gain 为非负线性增益，重采样至 48 kHz 并按总时长补齐或裁剪。

## 实现边界

- cli.mjs 使用 esbuild 打包，通过 Node 加载可信项目。项目具备当前进程权限，未提供沙箱，禁止直接运行不可信代码。
- packages/core 提供 JSX 与类型。Rust 子进程接收逐行 JSON，第一行是含 version、width、height 的头部，随后每行是一帧有序矩形数组。输出为无填充的 RGBA8 字节流。协议示例见 test/engine.test.mjs。
- src/main.rs 每帧实例化绘制并同步读回，src/rect.wgsl 处理圆角和抗锯齿。当前使用 FFmpeg 默认视频色彩转换与软件编码。尚未实现独立硬件验证、正式色彩管理或原生桌面时间线。
- 混合示例使用 ThreeRT 场景 API，未接入其独立渲染器或 PocketJS。已核实[上游版本和集成条件](PARITY.md#运行时核对)，设计目标见 [技术规划](技术规划.md)。

## GSAP 实验

[普通对象示例](examples/gsap.tsx) 在 Node 中创建 paused 时间线，手动调用 totalTime 并关闭自主 ticker。适用于独占该 JS 进程的离线场景。乱序测试覆盖首尾和中间时间点。禁止依赖 DOM、CSSPlugin、ScrollTrigger、实时回调或共享 ticker。GSAP 3.13.0 仅作为开发依赖，由 npm 安装，源码包不包含其库文件。其 [Standard License](https://gsap.com/standard-license/) 单独适用，发布含 GSAP 的应用或工具前需核对当时的分发条款。

## 离线预览实验

安装 ffplay 后执行 `npm run preview -- examples/product.tsx --at 120`。先渲染临时 MP4，随后由 ffplay 从指定帧对应的时间开始播放。空格暂停，右键拖动定位，S 单帧前进，Q 退出。采用音频主时钟，静音文件由播放器回退。正常退出后清理临时文件。该模式需等待导出完成，按帧交互可用下节的 studio 命令。

## 本机编码器探测

`npm run encoders` 依次尝试 libx264、NVENC、QSV、VA-API、VideoToolbox 和 AMF。也可指定 `npm run encoders -- h264_nvenc`，单项失败时以非零状态退出。Linux 下 VAAPI_DEVICE 默认 /dev/dri/renderD128。每项最多编码 30 秒，使用 90 帧 720p 高清色条，解码计数并核对 BT.709 有限范围标记。该命令测量 FFmpeg 测试链路，无法证明 FrameRT 的颜色转换精度、零拷贝或真实视频编码质量。常规 render 和 bench 仍固定使用 libx264。

## 本地交互预览

运行 `npm run studio -- examples/reel.tsx`，打开终端给出的本机地址。默认监听 127.0.0.1，端口可通过 PORT 设置。拖动时间条或用左右按钮逐帧检查。编辑入口、导入的模块或声明素材后自动重新加载，编译错误时保留上次有效场景。按 Ctrl+C 停止。

预览页面用浏览器显示 Rust 返回的 RGBA 帧。音轨由 FFmpeg 预混为 WAV，播放以音频为时钟，渲染较慢时可跳过显示帧。音频预览限 128 MiB，长片请使用离线预览。首次打开及改动后需要启动渲染器。调试版和软件适配器可能低于实时帧率。

## 从素材到批量交付

`npm run reel` 会构建并验证 [4 秒示例](examples/reel.tsx)。在 out/reel-* 查看字幕、转场的三个关键帧以及 H.264/AAC MP4、VP9/Opus WebM 和静音循环 GIF。示例中的 scene.mp4 由 intro.tsx 渲染并缩小至 768×432，音频为两处测试提示音。

- 在 videos 中声明本地素材。Video 的 frame 和 offset 均按合成帧率计数，二者之和决定源帧。请使用 Sequence 限定有效时段，越过片尾会报错。音轨单独在 audio 中声明。顺序播放复用解码流，向后定位或改变解码尺寸会从头重解码。大幅跳转可能较慢。
- Sequence 仅在 [start, start+duration) 调用子函数，传入局部帧。Transition 支持 slide、wipe。parseCaptions 读取标准 SRT 或 WebVTT 字符串，captionsAt 按给定帧号和帧率选取文本，重叠字幕以换行分隔。暂不解析样式和定位。
- 每条音轨可设置 start、offset、duration、fadeIn、fadeOut（均为帧）和 gain。各轨线性叠加，需为峰值预留空间。normalize-audio 输出相对增益建议，保留原文件，使用时乘到目标音轨的 gain 上。
- 在 variables 声明字符串、数值或布尔默认值，render 从上下文读取同名只读属性。未知属性和错误类型会被拒绝。quality 支持 draft、standard、high，作用于 MP4 与 WebM。

```sh
node cli.mjs init my-video
node cli.mjs compositions my-video
node cli.mjs doctor
node cli.mjs info
node cli.mjs docs
node cli.mjs lint examples/reel.tsx
node cli.mjs audio examples/assets/sync.wav
node cli.mjs normalize-audio target.wav --reference reference.wav
node cli.mjs render examples/reel.tsx --vars '{"title":"Studio"}' --quality draft --out out/demo.webm
node cli.mjs batch jobs.json
```

jobs.json 示例放在项目根目录，路径相对于清单。每项用独立进程顺序执行，单项失败后继续，最终 JSON 报告每项结果，任一失败时退出码为 1。只运行可信的 TSX 项目和清单。

```json
[
  {"entry":"examples/reel.tsx","out":"out/one.mp4"},
  {"entry":"examples/reel.tsx","out":"out/two.webm","vars":{"accent":"#81e3bc"}}
]
```

## HTML UI 与 3D 同帧验证

从项目根目录运行下列命令。依赖由 npm ci 安装，导出过程不需要浏览器。

```sh
npm run hybrid
npm run studio -- examples/hybrid.tsx
```

第一条命令检查 [Split Form 示例](examples/hybrid.tsx)，导出到独立的 out/hybrid-* 目录。第二条可选，用于交互预览。27 个立方体在 4 秒内旋转、散开、重新组合。展开幅度和进度条使用同一个帧函数。示例通过 @framert/core/hybrid 暴露两个实验组件。

- **Scene3D** 接收 @threert/scene 0.2.1 的 Scene、PerspectiveCamera、整数宽高和可选位置、透明度。适配器读取可见 Mesh 的三角形、顶点法线、变换和基础颜色，按 WebGPU 深度范围进行透视投影。每层在同一 wgpu 设备上拥有独立透明颜色附件与 Depth32Float 附件。2D 合成器直接采样颜色纹理，层间按声明顺序合成。每层最多 10 万个三角形，使用固定灯光。尚不处理贴图、骨骼动画、透明材质、完整 PBR 或 ThreeRT 原生光追。当前逐帧传输展开的顶点，面向小型验证场景。
- **Html** 接收 markup 字符串和已声明的 font ID。htmlparser2 解析 div、section、h1、p、span，将其展开为原生 Rect 和 Text。只支持 style 属性，定位相对父元素左上角，尺寸使用 px。可用 position:absolute、left、top、width、height、background、border-radius、color、font-size、opacity。颜色使用 #RRGGBB。透明度逐元素相乘。文字用显式坐标排布，建议一个元素只放一段文字。不执行脚本，不提供浏览器 DOM、外部 CSS、自动排版或完整 HTML 兼容性。

验证脚本解码并核对 120 帧 H.264、1280×720、30 fps。以 60、0、119、30 的顺序单独渲染 PNG，比对视频同帧模型和面板区域的平均通道绝对误差（8 位值分别小于 6 和 8），并检查展开条宽度。npm test 另用有重叠的网格检查深度与提交顺序无关、透明区域、半透明 UI 混合、尺寸变化和乱序重放。
