import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  defineVideo,
  Rect,
  Text,
  Path,
  Sequence,
  keyframes,
  tween,
  parseCaptions,
  captionsAt,
} from "@framert/core";
import { PathScene3D, PMREMGenerator } from "@framert/core/threert";

type FinishKey = "obsidian" | "titanium" | "abyss";

const FINISHES: Record<
  FinishKey,
  {
    labelZh: string;
    labelEn: string;
    hex: string;
    accentInt: number;
    bodyInt: number;
    finInt: number;
    rimInt: number;
  }
> = {
  obsidian: {
    labelZh: "黑曜石橙",
    labelEn: "OBSIDIAN ORANGE",
    hex: "#ff6b3d",
    accentInt: 0xff6b3d,
    bodyInt: 0x1b202c,
    finInt: 0x2c3344,
    rimInt: 0x52a8ff,
  },
  titanium: {
    labelZh: "钛空银蓝",
    labelEn: "TITANIUM SILVER",
    hex: "#5eb8ff",
    accentInt: 0x5eb8ff,
    bodyInt: 0xbfc8d8,
    finInt: 0x8d99ae,
    rimInt: 0xffa66b,
  },
  abyss: {
    labelZh: "深海青曜",
    labelEn: "ABYSS CYAN",
    hex: "#2ee6b8",
    accentInt: 0x2ee6b8,
    bodyInt: 0x13242b,
    finInt: 0x1f3a44,
    rimInt: 0x7b8cff,
  },
};

const FINISH_ORDER: FinishKey[] = ["obsidian", "titanium", "abyss"];

const CAPTIONS_ZH = parseCaptions(`WEBVTT

00:00.200 --> 00:02.900
AURA-01 · 硬件级光追与 2D 动效同帧合成

00:03.100 --> 00:06.900
五层精密结构同步爆炸拆解 · 3D 与 2D 零帧偏移

00:07.100 --> 00:09.900
同一份 TSX 参数驱动三套物理涂装与柔光色温

00:10.100 --> 00:11.900
无需 Chromium · 无需 Blender · 代码直出成片`);

const CAPTIONS_EN = parseCaptions(`WEBVTT

00:00.200 --> 00:02.900
AURA-01 · Hardware Path Tracing + 2D Motion HUD

00:03.100 --> 00:06.900
5-Layer Exploded Assembly Locked to One Frame Function

00:07.100 --> 00:09.900
One TSX Source Driving Live Physical Finishes & Softboxes

00:10.100 --> 00:11.900
Zero Chromium · Zero Blender · Write TypeScript. Render Native.`);

// Build the procedural 5-layer industrial hardware monolith in standard Three.js
const scene = new THREE.Scene();
scene.name = "aura_01_hardware";
scene.background = new THREE.Color(0x07090f);

const pmrem = new PMREMGenerator();
scene.environment = pmrem.fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.7;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(34, 1280 / 720, 0.1, 100);

const topLight = new THREE.DirectionalLight(0xfff4e6, 2.4);
topLight.position.set(3.5, 7.5, 3.0);
topLight.target.position.set(0, 1.1, 0);
scene.add(topLight);
scene.add(topLight.target);

const keySoftbox = new THREE.RectAreaLight(0xffffff, 18.0, 3.0, 2.6);
keySoftbox.userData.visible = false;
scene.add(keySoftbox);

const accentSoftbox = new THREE.RectAreaLight(0xff6b3d, 16.0, 2.6, 2.6);
accentSoftbox.position.set(-4.0, 2.2, 1.8);
accentSoftbox.lookAt(0, 1.0, 0);
accentSoftbox.userData.visible = false;
scene.add(accentSoftbox);

const rimSoftbox = new THREE.RectAreaLight(0x52a8ff, 14.0, 2.6, 2.6);
rimSoftbox.position.set(4.0, 2.2, -1.8);
rimSoftbox.lookAt(0, 1.0, 0);
rimSoftbox.userData.visible = false;
scene.add(rimSoftbox);

// Polished dark studio table reflecting the entire assembly
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(34, 34),
  new THREE.MeshStandardMaterial({
    color: 0x10141e,
    roughness: 0.13,
    metalness: 0.3,
  }),
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// Shared dynamic materials updated per frame / finish variant
const bodyMat = new THREE.MeshPhysicalMaterial({
  color: 0x1b202c,
  metalness: 0.88,
  roughness: 0.24,
  clearcoat: 0.65,
  clearcoatRoughness: 0.14,
});
const finMat = new THREE.MeshStandardMaterial({
  color: 0x2c3344,
  metalness: 0.92,
  roughness: 0.2,
});
const ringMat = new THREE.MeshPhysicalMaterial({
  color: 0xd8dee9,
  metalness: 0.94,
  roughness: 0.12,
  clearcoat: 1.0,
  clearcoatRoughness: 0.05,
});
const glowMat = new THREE.MeshStandardMaterial({
  color: 0x111111,
  emissive: 0xff6b3d,
  emissiveIntensity: 18.0,
  roughness: 0.15,
});
const coreShellMat = new THREE.MeshPhysicalMaterial({
  color: 0xff6b3d,
  emissive: 0xff6b3d,
  emissiveIntensity: 4.2,
  metalness: 0.7,
  roughness: 0.18,
});
const glassMat = new THREE.MeshPhysicalMaterial({
  color: 0xeaf6ff,
  metalness: 0.0,
  roughness: 0.025,
  transmission: 0.94,
  ior: 1.52,
  clearcoat: 1.0,
  clearcoatRoughness: 0.03,
});

const monolith = new THREE.Group();
scene.add(monolith);

// Layer 1: Magnetic Base Pedestal
const layerBase = new THREE.Group();
const baseMain = new THREE.Mesh(
  new THREE.CylinderGeometry(1.38, 1.54, 0.24, 64),
  bodyMat,
);
baseMain.position.y = 0.12;
const baseLip = new THREE.Mesh(
  new THREE.TorusGeometry(1.42, 0.022, 18, 96),
  glowMat,
);
baseLip.rotation.x = Math.PI / 2;
baseLip.position.y = 0.25;
layerBase.add(baseMain, baseLip);
monolith.add(layerBase);

// Layer 2: 24 Precision Radial Heatsink Fins + 36 Outer Micro Ticks (InstancedMesh)
const layerFins = new THREE.Group();
const finCount = 24;
const finsMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(0.06, 0.26, 0.42),
  finMat,
  finCount,
);
const tickCount = 36;
const ticksMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(0.028, 0.07, 0.09),
  ringMat,
  tickCount,
);
const dummy = new THREE.Object3D();
for (let i = 0; i < finCount; i++) {
  const a = (i / finCount) * Math.PI * 2;
  dummy.position.set(Math.cos(a) * 0.98, 0.42, Math.sin(a) * 0.98);
  dummy.rotation.set(0, -a + Math.PI / 2, 0);
  dummy.updateMatrix();
  finsMesh.setMatrixAt(i, dummy.matrix);
}
finsMesh.instanceMatrix.needsUpdate = true;

for (let i = 0; i < tickCount; i++) {
  const a = (i / tickCount) * Math.PI * 2;
  dummy.position.set(Math.cos(a) * 1.32, 0.42, Math.sin(a) * 1.32);
  dummy.rotation.set(0, -a + Math.PI / 2, 0);
  dummy.updateMatrix();
  ticksMesh.setMatrixAt(i, dummy.matrix);
}
ticksMesh.instanceMatrix.needsUpdate = true;

const finHub = new THREE.Mesh(
  new THREE.CylinderGeometry(0.76, 0.84, 0.24, 48),
  bodyMat,
);
finHub.position.y = 0.42;
layerFins.add(finHub, finsMesh, ticksMesh);
monolith.add(layerFins);

// Layer 3: Glowing Neural Core + Floating Plasma Ring
const layerCore = new THREE.Group();
const coreCrystal = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.42, 1),
  coreShellMat,
);
coreCrystal.position.y = 0.95;
const coreHalo = new THREE.Mesh(
  new THREE.TorusGeometry(0.76, 0.032, 20, 96),
  glowMat,
);
coreHalo.rotation.x = Math.PI / 2;
coreHalo.position.y = 0.95;
layerCore.add(coreCrystal, coreHalo);
monolith.add(layerCore);

// Layer 4: CNC Clearcoat Optical Aperture Bezel
const layerAperture = new THREE.Group();
const apertureBezel = new THREE.Mesh(
  new THREE.TorusGeometry(1.14, 0.085, 28, 96),
  ringMat,
);
apertureBezel.rotation.x = Math.PI / 2;
apertureBezel.position.y = 0.82;
layerAperture.add(apertureBezel);
monolith.add(layerAperture);

// Layer 5: Optical Glass Dome (transmission + IOR 1.52)
const layerDome = new THREE.Group();
const domeSphere = new THREE.Mesh(
  new THREE.SphereGeometry(1.06, 56, 40),
  glassMat,
);
domeSphere.position.y = 1.02;
layerDome.add(domeSphere);
monolith.add(layerDome);

function wavePath(frame: number, width: number, height: number, amp: number) {
  const pts: string[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = Math.round(u * width);
    const env = Math.sin(u * Math.PI);
    const y = Math.round(
      height / 2 +
        Math.sin(u * Math.PI * 5 - frame * 0.28) * (height * 0.36 * amp * env) +
        Math.cos(u * Math.PI * 9 + frame * 0.16) * (height * 0.14 * amp * env),
    );
    pts.push(`${i === 0 ? "M" : "L"}${x} ${y}`);
  }
  return pts.join(" ");
}

const fps: [number, number] = [30, 1];

export default defineVideo({
  width: 1280,
  height: 720,
  fps,
  frames: 360,
  fonts: { ui: "assets/demo.otf" },
  audio: [{ src: "assets/aura-beat.wav", start: 0, duration: 360, gain: 0.9 }],
  variables: {
    finish: "obsidian",
    lang: "zh",
    mode: "live",
    spp: 4,
  },
  render({ frame, time, variables }) {
    const baseFinish: FinishKey =
      variables.finish === "titanium" || variables.finish === "abyss"
        ? variables.finish
        : "obsidian";
    const isEn = variables.lang === "en";
    const shot = frame < 90 ? 0 : frame < 210 ? 1 : frame < 300 ? 2 : 3;

    // Shot 3 cycles through the 3 physical finishes starting from the requested SKU
    const finishIndex = FINISH_ORDER.indexOf(baseFinish);
    const activeFinish: FinishKey =
      shot === 2
        ? FINISH_ORDER[(finishIndex + Math.floor((frame - 210) / 30)) % 3]!
        : baseFinish;
    const theme = FINISHES[activeFinish];

    // Smoothly drive physical material & light colors from active finish
    bodyMat.color.setHex(theme.bodyInt);
    finMat.color.setHex(theme.finInt);
    glowMat.emissive.setHex(theme.accentInt);
    coreShellMat.color.setHex(theme.accentInt);
    coreShellMat.emissive.setHex(theme.accentInt);
    accentSoftbox.color.setHex(theme.accentInt);
    rimSoftbox.color.setHex(theme.rimInt);

    // Master explosion curve synchronized with both 3D layers and 2D telemetry HUD
    const explode = keyframes(frame, [
      [0, 0],
      [88, 0],
      [126, 1],
      [205, 1],
      [220, 0.38],
      [295, 0.38],
      [312, 0],
      [359, 0],
    ]);

    // Emissive energy pulse (hits peaks on shot cuts & magnetic snap at frame 312)
    const snapFlash =
      frame >= 306 && frame <= 336
        ? Math.sin(((frame - 306) / 30) * Math.PI) * 14.0
        : 0;
    const wake = tween(frame, [0, 32], [0.15, 1], "easeOutCubic");
    const pulse = 0.85 + 0.25 * Math.sin(frame * 0.22);
    glowMat.emissiveIntensity = (15.0 * wake + snapFlash) * pulse;
    coreShellMat.emissiveIntensity = (3.6 * wake + snapFlash * 0.25) * pulse;

    // Position the 5 hardware layers along Y
    layerBase.position.y = 0;
    layerFins.position.y = 0.36 * explode;
    layerFins.rotation.y = frame * 0.012 + explode * 0.6;
    layerCore.position.y = 0.82 * explode + 0.05 * Math.sin(frame * 0.14);
    coreCrystal.rotation.set(frame * 0.025, frame * 0.038, 0.2);
    layerAperture.position.y = 1.28 * explode;
    layerDome.position.y = 1.72 * explode;

    // Sweeping key softbox in Shot 1, elevated studio fill afterwards
    const sweepAngle = tween(frame, [0, 89], [-1.35, 1.15], "easeOutCubic");
    keySoftbox.position.set(
      Math.sin(sweepAngle) * 4.4,
      2.6 + 0.5 * explode,
      Math.cos(sweepAngle) * 3.8,
    );
    keySoftbox.lookAt(0, 1.0 + 0.7 * explode, 0);
    keySoftbox.intensity = 4.0 + 16.0 * wake;

    // Choreographed camera across the 4 shots
    const orbit = (frame / 360) * Math.PI * 1.45 - 0.5;
    const camDist = keyframes(frame, [
      [0, 5.2],
      [89, 4.9],
      [130, 6.6],
      [209, 6.5],
      [299, 5.4],
      [359, 6.9],
    ]);
    const camY = keyframes(frame, [
      [0, 1.9],
      [89, 1.78],
      [130, 2.55],
      [209, 2.7],
      [299, 2.1],
      [359, 2.45],
    ]);
    const lookY = 0.96 + 0.86 * explode + (shot === 3 ? 0.42 : 0);
    camera.position.set(
      Math.sin(orbit) * camDist,
      camY,
      Math.cos(orbit) * camDist,
    );
    camera.lookAt(0, lookY, 0);

    const renderMode = variables.mode === "reference" ? "reference" : "live";
    const introIn = tween(frame, [6, 32], [0, 1], "easeOutCubic");
    const explodeHud =
      frame >= 94 && frame <= 206
        ? Math.min(
            tween(frame, [94, 114], [0, 1], "easeOutCubic"),
            tween(frame, [192, 206], [1, 0], "easeOutCubic"),
          )
        : 0;
    const outroIn = tween(frame, [312, 336], [0, 1], "easeOutCubic");
    const caption = captionsAt(isEn ? CAPTIONS_EN : CAPTIONS_ZH, frame, fps);
    const shotNames = isEn
      ? ["01 / AWAKEN", "02 / EXPLODE", "03 / FINISHES", "04 / MONOLITH"]
      : ["01 / 材质唤醒", "02 / 爆炸拆解", "03 / 物理涂装", "04 / 品牌定版"];

    return (
      <>
        <PathScene3D
          id="aura-01"
          scene={scene}
          camera={camera}
          width={1280}
          height={720}
          mode={renderMode}
          spp={variables.spp}
          bounces={4}
          preset="cinematic"
          toneMapping={THREE.ACESFilmicToneMapping}
          toneMappingExposure={1.06}
          frame={frame}
          time={time}
        />

        {/* Top hairline & synchronized shot indicator */}
        <Rect
          x={48}
          y={34}
          width={12}
          height={12}
          radius={6}
          fill={theme.hex}
          opacity={introIn}
        />
        <Text
          x={70}
          y={46}
          width={240}
          font="ui"
          size={18}
          fill="#f4f6fc"
          opacity={introIn}
        >
          AURA-01
        </Text>
        <Text
          x={820}
          y={46}
          width={412}
          align="right"
          font="ui"
          size={15}
          fill="#9aa3ba"
          opacity={introIn}
        >
          {`${shotNames[shot]}   ·   ${isEn ? theme.labelEn : theme.labelZh}`}
        </Text>
        <Rect
          x={48}
          y={64}
          width={1184}
          height={1}
          fill="#30374c"
          opacity={0.75 * introIn}
        />

        {/* Shot 1: Opening Hero Title */}
        <Sequence frame={frame} start={0} duration={90}>
          {(local) => {
            const a = Math.min(
              tween(local, [10, 34], [0, 1], "easeOutCubic"),
              tween(local, [74, 89], [1, 0], "easeOutCubic"),
            );
            return (
              <>
                <Text
                  x={48}
                  y={162}
                  width={420}
                  font="ui"
                  size={54}
                  fill="#f4f6fc"
                  opacity={a}
                >
                  AURA-01
                </Text>
                <Text
                  x={50}
                  y={216}
                  width={360}
                  lineHeight={24}
                  font="ui"
                  size={17}
                  fill={theme.hex}
                  opacity={a}
                >
                  {isEn
                    ? "Acoustic Neural Core · Path-Traced in Native wgpu"
                    : "声学神经核心 · 原生硬件路径追踪实时渲染"}
                </Text>
              </>
            );
          }}
        </Sequence>

        {/* Shot 2: Synchronized 2D Engineering Callouts & Live Waveform */}
        {explodeHud > 0.01 ? (
          <>
            {/* Left leader lines pointing toward glass dome & glowing core */}
            <Path
              x={318}
              y={160}
              width={220}
              height={190}
              d="M0 24 H136 L210 72 M0 128 H128 L206 168"
              filled={false}
              strokeWidth={2}
              fill={theme.hex}
              opacity={0.85 * explodeHud}
            />
            <Rect
              x={48}
              y={152}
              width={270}
              height={74}
              radius={10}
              fill="#0b0e16"
              opacity={0.82 * explodeHud}
            />
            <Text
              x={64}
              y={180}
              width={238}
              font="ui"
              size={14}
              fill={theme.hex}
              opacity={explodeHud}
            >
              OPTICAL DOME · IOR 1.52
            </Text>
            <Text
              x={64}
              y={206}
              width={238}
              font="ui"
              size={14}
              fill="#d5dceb"
              opacity={explodeHud}
            >
              {isEn ? "Transmission 94% · Clearcoat" : "光学透射 94% · 物理折射罩"}
            </Text>

            <Rect
              x={48}
              y={252}
              width={270}
              height={74}
              radius={10}
              fill="#0b0e16"
              opacity={0.82 * explodeHud}
            />
            <Text
              x={64}
              y={280}
              width={238}
              font="ui"
              size={14}
              fill={theme.hex}
              opacity={explodeHud}
            >
              NEURAL CORE · EMISSIVE
            </Text>
            <Text
              x={64}
              y={306}
              width={238}
              font="ui"
              size={14}
              fill="#d5dceb"
              opacity={explodeHud}
            >
              {isEn ? "24 Instanced CNC Heatsink Fins" : "24 枚实例散热鳍片 · 实时自发光"}
            </Text>

            {/* Right Telemetry Card locked to the exact 3D explode curve */}
            <Rect
              x={952}
              y={152}
              width={280}
              height={176}
              radius={12}
              fill="#0b0e16"
              opacity={0.84 * explodeHud}
            />
            <Text
              x={972}
              y={182}
              width={140}
              font="ui"
              size={14}
              fill="#9aa3ba"
              opacity={explodeHud}
            >
              EXPLOSION
            </Text>
            <Text
              x={1092}
              y={182}
              width={120}
              align="right"
              font="monospace"
              size={16}
              fill={theme.hex}
              opacity={explodeHud}
            >
              {`${String(Math.round(explode * 100)).padStart(3, "0")}%`}
            </Text>
            <Rect
              x={972}
              y={198}
              width={240}
              height={6}
              radius={3}
              fill="#262d42"
              opacity={explodeHud}
            />
            <Rect
              x={972}
              y={198}
              width={Math.max(4, Math.round(240 * explode))}
              height={6}
              radius={3}
              fill={theme.hex}
              opacity={explodeHud}
            />
            <Text
              x={972}
              y={236}
              width={240}
              font="ui"
              size={13}
              fill="#9aa3ba"
              opacity={explodeHud}
            >
              ACOUSTIC PULSE · 48 kHz
            </Text>
            <Path
              x={972}
              y={248}
              width={240}
              height={62}
              d={wavePath(frame, 240, 62, 0.45 + 0.55 * explode)}
              filled={false}
              strokeWidth={3}
              fill={theme.hex}
              opacity={explodeHud}
            />
          </>
        ) : (
          []
        )}

        {/* Shot 3: Finish Swatch Bar */}
        <Sequence frame={frame} start={210} duration={90}>
          {(local) => {
            const a = Math.min(
              tween(local, [0, 12], [0, 1], "easeOutCubic"),
              tween(local, [78, 89], [1, 0], "easeOutCubic"),
            );
            return (
              <>
                <Rect
                  x={48}
                  y={104}
                  width={290}
                  height={98}
                  radius={12}
                  fill="#0b0e16"
                  opacity={0.84 * a}
                />
                <Text
                  x={66}
                  y={132}
                  width={254}
                  font="ui"
                  size={13}
                  fill="#9aa3ba"
                  opacity={a}
                >
                  {isEn ? "LIVE VARIANT FINISH" : "变量驱动涂装变体"}
                </Text>
                <Text
                  x={66}
                  y={162}
                  width={254}
                  font="ui"
                  size={22}
                  fill="#f4f6fc"
                  opacity={a}
                >
                  {isEn ? theme.labelEn : theme.labelZh}
                </Text>
                {FINISH_ORDER.map((k, idx) => (
                  <Rect
                    x={66 + idx * 34}
                    y={178}
                    width={k === activeFinish ? 24 : 12}
                    height={8}
                    radius={4}
                    fill={FINISHES[k].hex}
                    opacity={(k === activeFinish ? 1 : 0.4) * a}
                  />
                ))}
              </>
            );
          }}
        </Sequence>

        {/* Shot 4: Centered Brand Lockup */}
        {outroIn > 0.01 ? (
          <>
            <Text
              x={240}
              y={144}
              width={800}
              align="center"
              font="ui"
              size={60}
              fill="#f4f6fc"
              opacity={outroIn}
            >
              AURA-01
            </Text>
            <Text
              x={240}
              y={188}
              width={800}
              align="center"
              font="ui"
              size={19}
              fill={theme.hex}
              opacity={outroIn}
            >
              Write TypeScript. Render Native.
            </Text>
          </>
        ) : (
          []
        )}

        {/* Synchronized Subtitle Bar + Timeline Scrubber */}
        {caption ? (
          <>
            <Rect
              x={240}
              y={638}
              width={800}
              height={44}
              radius={10}
              fill="#0a0d14"
              opacity={0.78}
            />
            <Text
              x={260}
              y={667}
              width={760}
              align="center"
              font="ui"
              size={18}
              fill="#f4f6fc"
            >
              {caption}
            </Text>
          </>
        ) : (
          []
        )}

        <Rect x={48} y={698} width={1184} height={4} radius={2} fill="#252c40" />
        <Rect
          x={48}
          y={698}
          width={Math.max(6, Math.round((1184 * (frame + 1)) / 360))}
          height={4}
          radius={2}
          fill={theme.hex}
        />
      </>
    );
  },
});
