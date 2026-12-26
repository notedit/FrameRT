# FrameRT · 0.0.1 工程原型

用 TypeScript / JSX 描述逐帧画面，Rust + wgpu 离屏绘制，FFmpeg 输出 PNG 或静音 H.264 MP4。无需 Chromium。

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

## 编写场景

从 [示例](examples/intro.tsx) 复制一个 TSX 到 examples 下。默认导出 defineVideo，fps 为分子分母对，frame 从 0 到 frames−1，time 为秒。保持 render 纯函数以支持乱序定位。尺寸上限 4096×4096，MP4 要求宽高均为偶数。坐标从左上角起算，颜色用 #RRGGBB，背景默认为不透明黑色。Rect 支持位置、宽高、圆角和透明度，Group 与 Fragment 只负责组织子节点。tween 支持 linear 和 easeOutCubic。

## 实现边界

- cli.mjs 使用 esbuild 打包，通过 Node 加载可信项目。项目具备当前进程权限，未提供沙箱，禁止直接运行不可信代码。
- packages/core 提供 JSX 与类型。Rust 子进程接收逐行 JSON，第一行是含 version、width、height 的头部，随后每行是一帧有序矩形数组。输出为无填充的 RGBA8 字节流。协议示例见 test/engine.test.mjs。
- src/main.rs 每帧实例化绘制并同步读回，src/rect.wgsl 处理圆角和抗锯齿。当前使用 FFmpeg 默认视频色彩转换与软件编码。尚未实现独立硬件验证、正式色彩管理、音轨、文字、3D 或实时预览。
- PocketJS 和 ThreeRT 尚待上游接口确认。后续计划见 [技术规划](技术规划.md)。

## GSAP 实验

[普通对象示例](examples/gsap.tsx) 在 Node 中创建 paused 时间线，手动调用 totalTime 并关闭自主 ticker。适用于独占该 JS 进程的离线场景。乱序测试覆盖首尾和中间时间点。禁止依赖 DOM、CSSPlugin、ScrollTrigger、实时回调或共享 ticker。GSAP 3.13.0 仅作为开发依赖，由 npm 安装，源码包不包含其库文件。其 [Standard License](https://gsap.com/standard-license/) 单独适用，发布含 GSAP 的应用或工具前需核对当时的分发条款。
