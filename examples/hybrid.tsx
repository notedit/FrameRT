import { defineVideo, Rect } from "@framert/core";
import { Scene3D, Html } from "@framert/core/hybrid";
import {
  Scene,
  PerspectiveCamera,
  Group,
  Mesh,
  MeshStandardMaterial,
  BoxGeometry,
} from "@threert/scene";

const scene = new Scene(),
  camera = new PerspectiveCamera(36, 1, 0.1, 50);
camera.position.z = 13.6;
const assembly = new Group();
scene.add(assembly);
const geometry = new BoxGeometry(0.88, 0.88, 0.88);
const paint = [0x987bff, 0xff6941, 0xe5e1ff].map(
  (color) => new MeshStandardMaterial({ color }),
);
for (let i = -1; i <= 1; i++)
  for (let j = -1; j <= 1; j++)
    for (let k = -1; k <= 1; k++) {
      const material =
        (i === 0 && j === 0) || (j === 0 && k === 0)
          ? 1
          : i + j + k === 2
            ? 2
            : 0;
      const box = new Mesh(geometry, paint[material]);
      box.position.set(i, j, k);
      assembly.add(box);
    }
const ink = "#f4f1ff",
  muted = "#a7a6ba",
  orange = "#ff724b";
const grid = Array.from({ length: 17 }, (_, i) => i);
export default defineVideo({
  width: 1280,
  height: 720,
  frames: 120,
  fps: [30, 1],
  fonts: { ui: "assets/demo.otf" },
  render({ frame }) {
    const phase = (frame / 120) * 2 * Math.PI,
      spread = (1 - Math.cos(phase)) / 2;
    assembly.rotation.set(0.47 + 0.12 * Math.sin(phase), phase - 0.65, 0.08);
    assembly.children.forEach((box, index) => {
      const step = 0.96 + 0.52 * spread;
      box.position.set(
        Math.floor(index / 9) * step - step,
        ((Math.floor(index / 3) % 3) - 1) * step,
        ((index % 3) - 1) * step,
      );
    });
    return (
      <>
        <Rect width={1280} height={720} fill="#101017" />
        {grid.map((i) => (
          <Rect x={448 + i * 48} y={84} width={1} height={550} fill="#23222f" />
        ))}
        {grid.slice(0, 12).map((i) => (
          <Rect x={448} y={95 + i * 48} width={768} height={1} fill="#23222f" />
        ))}
        <Html
          font="ui"
          markup={`
 <section style="left:64px;top:40px;color:${ink}">
 <div style="width:16px;height:16px;top:6px;background:${orange};border-radius:8px"></div>
 <span style="left:30px;font-size:23px">FrameRT</span>
 <span style="left:997px;top:3px;color:${muted};font-size:17px">3D   /   NATIVE</span>
 <div style="top:44px;width:1152px;height:1px;background:#383744"></div>
 <span style="top:133px;color:${orange};font-size:19px">MOTION STUDY    01</span>
 <h1 style="top:165px;font-size:94px">Split</h1>
 <h1 style="top:257px;font-size:94px">Form</h1>
 <p style="top:407px;font-size:20px;color:${muted}">27 blocks. One timeline.</p>
 <p style="top:440px;font-size:20px;color:${muted}">ThreeRT scene + HTML</p>
 </section>`}
        />
        <Scene3D
          scene={scene}
          camera={camera}
          width={720}
          height={720}
          x={465}
        />
        <Html
          font="ui"
          markup={`
 <section style="left:933px;top:477px">
 <div style="width:270px;height:102px;background:#29283c;opacity:0.93;border-radius:15px"></div>
 <span style="left:20px;top:15px;font-size:17px;color:${muted}">EXPANSION</span>
 <span style="left:186px;top:12px;font-size:21px">${String(Math.round(spread * 100)).padStart(3, "0")}%</span>
 <div style="left:20px;top:65px;width:230px;height:7px;background:#56516a;border-radius:4px"></div>
 <div style="left:20px;top:65px;width:${Math.max(1, Math.round(spread * 230))}px;height:7px;background:${orange};border-radius:4px"></div>
 </section>
 <div style="left:64px;top:637px;width:1152px;height:2px;background:#383744"></div>
 <div style="left:64px;top:637px;width:${Math.round((frame + 1) * 9.6)}px;height:2px;background:${orange}"></div>
 <span style="left:64px;top:655px;font-size:17px;color:${muted}">FRAME    ${String(frame + 1).padStart(3, "0")}    /    120</span>
 <span style="left:1026px;top:655px;font-size:17px;color:${muted}">1280 x 720    /    30 FPS</span>`}
        />
      </>
    );
  },
});
