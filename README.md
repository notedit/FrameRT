# FrameRT · 0.1 开发预览

用 TypeScript / JSX 描述逐帧画面，Rust + wgpu 离屏绘制，FFmpeg 输出 PNG 或H.264 MP4（支持单轨 AAC）。无需 Chromium。

## 本地运行

已在 Linux x86_64、Node 24、Rust 1.88、Mesa llvmpipe 上验证。需 npm、Cargo、可用的 wgpu 适配器和带 libx264 的 FFmpeg / ffprobe。如通过 rustup 安装但 cargo 未进入 PATH，在 bash 中先执行 `source "$HOME/.cargo/env"`。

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

在 out/benchmark.json 读取结果。参数是 1–100 次重复运行，默认 5 次。使用 [intro.tsx](examples/intro.tsx) 的 1280×720、90 帧固定动画，预生成一次约 316 MiB 的临时 RGBA 文件，结束后清理。每次运行另起进程，统计墙钟耗时中位数，编译不计时。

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
- audio 数组支持一条本地 WAV。start 为起始帧号，gain 为非负线性增益，重采样至 48 kHz 并按总时长补齐或裁剪。

## 实现边界

- cli.mjs 使用 esbuild 打包，通过 Node 加载可信项目。项目具备当前进程权限，未提供沙箱，禁止直接运行不可信代码。
- packages/core 提供 JSX 与类型。Rust 子进程接收逐行 JSON，第一行是含 version、width、height 的头部，随后每行是一帧有序矩形数组。输出为无填充的 RGBA8 字节流。协议示例见 test/engine.test.mjs。
- src/main.rs 每帧实例化绘制并同步读回，src/rect.wgsl 处理圆角和抗锯齿。当前使用 FFmpeg 默认视频色彩转换与软件编码。尚未实现独立硬件验证、正式色彩管理、3D 或实时预览。
- PocketJS 和 ThreeRT 尚待上游接口确认。后续计划见 [技术规划](技术规划.md)。

## GSAP 实验

[普通对象示例](examples/gsap.tsx) 在 Node 中创建 paused 时间线，手动调用 totalTime 并关闭自主 ticker。适用于独占该 JS 进程的离线场景。乱序测试覆盖首尾和中间时间点。禁止依赖 DOM、CSSPlugin、ScrollTrigger、实时回调或共享 ticker。GSAP 3.13.0 仅作为开发依赖，由 npm 安装，源码包不包含其库文件。其 [Standard License](https://gsap.com/standard-license/) 单独适用，发布含 GSAP 的应用或工具前需核对当时的分发条款。

## 离线预览实验

安装 ffplay 后执行 `npm run preview -- examples/product.tsx --at 120`。先渲染临时 MP4，随后由 ffplay 从指定帧对应的时间开始播放。空格暂停，右键拖动定位，S 单帧前进，Q 退出。采用音频主时钟，静音文件由播放器回退。正常退出后清理临时文件。该模式需等待导出完成，实时 wgpu 窗口与精确交互定位仍在 #11 跟踪。

## 本机编码器探测

`npm run encoders` 依次尝试 libx264、NVENC、QSV、VA-API、VideoToolbox 和 AMF。也可指定 `npm run encoders -- h264_nvenc`，单项失败时以非零状态退出。Linux 下 VAAPI_DEVICE 默认 /dev/dri/renderD128。每项最多编码 30 秒，使用 90 帧 720p 高清色条，解码计数并核对 BT.709 有限范围标记。该命令测量 FFmpeg 测试链路，无法证明 FrameRT 的颜色转换精度、零拷贝或真实视频编码质量。常规 render 和 bench 仍固定使用 libx264。
