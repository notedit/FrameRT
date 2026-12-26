import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { defineVideo, Rect, Text, keyframes, tween } from "@framert/core";
import { PathScene3D, PMREMGenerator } from "@framert/core/threert";

// Code-to-Cinema Split-Screen Demo:
// Left 42%: live TSX / Three.js inspector panel with real-time animated parameter sliders
// Right 58%: hardware path-traced ThreeRT viewport responding physically frame-by-frame
//   Phase 1 (0-3s):   Matte Ceramic -> Mirror Liquid Chrome (metalness & roughness)
//   Phase 2 (3-6s):   Liquid Chrome -> Optical Crystal Glass (transmission & IOR refracting rear neon bars)
//   Phase 3 (6-8.5s): Warm 3200K Studio -> Cool 7800K Cyber Rim + Camera FOV dolly
//   Phase 4 (8.5-10s): Final balanced showcase + engine summary

const scene = new THREE.Scene();
scene.name = "code_to_cinema";
scene.background = new THREE.Color(0x090c14);

const pmrem = new PMREMGenerator();
scene.environment = pmrem.fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.78;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(34, 744 / 720, 0.1, 100);

const dirLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
dirLight.position.set(3.5, 6.2, 4.0);
scene.add(dirLight);

const keyBox = new THREE.RectAreaLight(0xff9e5e, 18.0, 2.8, 3.0);
keyBox.position.set(-3.4, 2.3, 2.2);
keyBox.lookAt(0, 1.15, 0);
keyBox.userData.visible = false;
scene.add(keyBox);

const rimBox = new THREE.RectAreaLight(0x4aa8ff, 15.0, 2.4, 3.0);
rimBox.position.set(3.6, 2.1, -1.6);
rimBox.lookAt(0, 1.15, 0);
rimBox.userData.visible = false;
scene.add(rimBox);

// Glossy dark floor
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(28, 28),
  new THREE.MeshStandardMaterial({
    color: 0x111520,
    roughness: 0.14,
    metalness: 0.25,
  }),
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// Pedestal
const pedestal = new THREE.Mesh(
  new THREE.CylinderGeometry(1.05, 1.18, 0.2, 64),
  new THREE.MeshStandardMaterial({
    color: 0x1c212f,
    roughness: 0.25,
    metalness: 0.85,
  }),
);
pedestal.position.y = 0.1;
scene.add(pedestal);

// Rear neon light bars so optical glass transmission & IOR visibly bend light behind the sculpture!
const rearBars = new THREE.Group();
const barMatA = new THREE.MeshStandardMaterial({
  color: 0x111111,
  emissive: 0xff6b3d,
  emissiveIntensity: 14.0,
  roughness: 0.2,
});
const barMatB = new THREE.MeshStandardMaterial({
  color: 0x111111,
  emissive: 0x3ec6ff,
  emissiveIntensity: 14.0,
  roughness: 0.2,
});
for (let i = -2; i <= 2; i++) {
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 2.8, 0.08),
    i % 2 === 0 ? barMatA : barMatB,
  );
  bar.position.set(i * 0.62, 1.5, -2.2);
  rearBars.add(bar);
}
scene.add(rearBars);

// Hero morphing physical sculpture
const heroMat = new THREE.MeshPhysicalMaterial({
  color: 0xedf1fa,
  metalness: 0.05,
  roughness: 0.78,
  transmission: 0.0,
  ior: 1.45,
  clearcoat: 0.2,
  clearcoatRoughness: 0.12,
});

const heroGroup = new THREE.Group();
heroGroup.position.y = 1.25;
scene.add(heroGroup);

const heroKnot = new THREE.Mesh(
  new THREE.TorusKnotGeometry(0.58, 0.19, 160, 32),
  heroMat,
);
heroGroup.add(heroKnot);

const orbitRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.12, 0.022, 18, 96),
  new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: 0xff6b3d,
    emissiveIntensity: 12.0,
    roughness: 0.2,
  }),
);
orbitRing.rotation.x = Math.PI / 2;
orbitRing.position.y = 0.21;
scene.add(orbitRing);

function lerpColor(hexA: number, hexB: number, t: number) {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  return a.lerp(b, t);
}

function Meter({
  y,
  label,
  valueText,
  ratio,
  active,
  accent,
}: {
  y: number;
  label: string;
  valueText: string;
  ratio: number;
  active: boolean;
  accent: string;
}) {
  return (
    <>
      <Rect
        x={28}
        y={y - 6}
        width={480}
        height={38}
        radius={8}
        fill={active ? "#192033" : "#101420"}
        opacity={active ? 1 : 0.75}
      />
      <Text
        x={42}
        y={y + 15}
        width={190}
        font="monospace"
        size={13}
        fill={active ? "#f4f6fc" : "#8b94ad"}
      >
        {label}
      </Text>
      <Text
        x={232}
        y={y + 15}
        width={100}
        align="right"
        font="monospace"
        size={13}
        fill={active ? accent : "#b5bfd6"}
      >
        {valueText}
      </Text>
      <Rect x={346} y={y + 8} width={148} height={6} radius={3} fill="#252c40" />
      <Rect
        x={346}
        y={y + 8}
        width={Math.max(4, Math.round(148 * Math.min(1, Math.max(0, ratio))))}
        height={6}
        radius={3}
        fill={active ? accent : "#5c6682"}
      />
    </>
  );
}

export default defineVideo({
  width: 1280,
  height: 720,
  fps: [30, 1],
  frames: 300,
  fonts: { ui: "assets/demo.otf" },
  audio: [{ src: "assets/aura-beat.wav", start: 0, duration: 300, fadeOut: 20, gain: 0.7 }],
  variables: {
    mode: "live",
    spp: 4,
  },
  render({ frame, time, variables }) {
    const phase = frame < 90 ? 0 : frame < 180 ? 1 : frame < 255 ? 2 : 3;

    // Physical parameters driven deterministically by keyframes
    const metalness = keyframes(frame, [
      [0, 0.04],
      [78, 0.98],
      [90, 0.98],
      [118, 0.02],
      [254, 0.02],
      [285, 0.45],
      [299, 0.45],
    ]);
    const roughness = keyframes(frame, [
      [0, 0.76],
      [78, 0.06],
      [90, 0.06],
      [118, 0.02],
      [254, 0.02],
      [285, 0.05],
      [299, 0.05],
    ]);
    const transmission = keyframes(frame, [
      [0, 0.0],
      [90, 0.0],
      [130, 0.96],
      [254, 0.96],
      [285, 0.72],
      [299, 0.72],
    ]);
    const ior = keyframes(frame, [
      [0, 1.45],
      [115, 1.12],
      [178, 1.85],
      [254, 1.54],
      [299, 1.54],
    ]);
    const lightBlend = keyframes(frame, [
      [0, 0.0],
      [180, 0.0],
      [250, 1.0],
      [299, 0.35],
    ]);
    const fov = keyframes(frame, [
      [0, 33],
      [180, 33],
      [250, 44],
      [299, 36],
    ]);

    const kelvin = Math.round(3200 + lightBlend * 4600);
    const accent = phase === 0 ? "#ff7a45" : phase === 1 ? "#3ec6ff" : phase === 2 ? "#7a8cff" : "#2ee6b8";

    // Apply parameters directly to Three.js physical material & lights
    heroMat.metalness = metalness;
    heroMat.roughness = roughness;
    heroMat.transmission = transmission;
    heroMat.ior = ior;
    heroMat.clearcoat = 0.25 + 0.75 * Math.max(metalness, transmission);
    heroMat.color.copy(lerpColor(0xf0ece4, 0xdcf4ff, transmission));
    heroMat.needsUpdate = true;

    keyBox.color.copy(lerpColor(0xff9854, 0x62b4ff, lightBlend));
    rimBox.color.copy(lerpColor(0x4aa8ff, 0xff5a8a, lightBlend));
    orbitRing.material.emissive.copy(lerpColor(0xff6b3d, 0x3ec6ff, lightBlend));

    const angle = (frame / 300) * Math.PI * 2;
    heroKnot.rotation.set(0.3 + angle * 0.75, angle * 1.1, 0.14 * Math.sin(angle));

    camera.fov = fov;
    camera.updateProjectionMatrix();
    const camR = 4.65 - 0.35 * lightBlend;
    camera.position.set(
      Math.sin(angle * 0.45 - 0.3) * camR,
      1.85 + 0.22 * Math.sin(angle),
      Math.cos(angle * 0.45 - 0.3) * camR,
    );
    camera.lookAt(0, 1.18, 0);

    const renderMode = variables.mode === "reference" ? "reference" : "live";
    const phaseLabels = [
      "01 · CERAMIC → LIQUID CHROME",
      "02 · CHROME → OPTICAL GLASS",
      "03 · SOFTBOX KELVIN + FOV DOLLY",
      "04 · CODE-TO-CINEMA · NATIVE WGPU",
    ];

    // Smooth vertical highlight bar inside the code snippet
    const highlightLine = phase === 0 ? 3 : phase === 1 ? 5 : phase === 2 ? 7 : 8;
    const highlightY = 128 + highlightLine * 26;

    const codeLines = [
      "const mat = new THREE.MeshPhysicalMaterial({",
      `  color: ${transmission > 0.5 ? "0xdcf4ff" : "0xf0ece4"},`,
      `  metalness: ${metalness.toFixed(2)},`,
      `  roughness: ${roughness.toFixed(2)},`,
      `  transmission: ${transmission.toFixed(2)},`,
      `  ior: ${ior.toFixed(2)},`,
      "});",
      `keyLight.temp = ${kelvin}K;  camera.fov = ${fov.toFixed(1)};`,
      `<PathScene3D scene={s} camera={c} spp={${variables.spp}} />`,
    ];

    const fade = tween(frame, [0, 16], [0, 1], "easeOutCubic");

    return (
      <>
        {/* Full dark studio backdrop */}
        <Rect width={1280} height={720} fill="#080b12" />

        {/* Right 58%: Native ThreeRT Hardware Path-Traced Viewport */}
        <PathScene3D
          id="code-to-cinema"
          scene={scene}
          camera={camera}
          width={744}
          height={720}
          x={536}
          y={0}
          mode={renderMode}
          spp={variables.spp}
          bounces={5}
          preset="cinematic"
          toneMapping={THREE.ACESFilmicToneMapping}
          toneMappingExposure={1.06}
          frame={frame}
          time={time}
        />

        {/* Subtle vertical divider between IDE panel and 3D cinema viewport */}
        <Rect x={535} y={0} width={2} height={720} fill="#232a3d" />

        {/* Left 42%: Live Code & Telemetry Inspector */}
        <Rect x={0} y={0} width={535} height={720} fill="#0b0e16" />

        {/* IDE top bar */}
        <Rect x={28} y={28} width={10} height={10} radius={5} fill="#ff5f56" />
        <Rect x={46} y={28} width={10} height={10} radius={5} fill="#ffbd2e" />
        <Rect x={64} y={28} width={10} height={10} radius={5} fill="#27c93f" />
        <Text x={90} y={38} width={220} font="monospace" size={14} fill="#eef1fa">
          code-to-cinema.tsx
        </Text>
        <Text
          x={320}
          y={38}
          width={188}
          align="right"
          font="monospace"
          size={13}
          fill={accent}
        >
          {`FRAME ${String(frame + 1).padStart(3, "0")}/300`}
        </Text>
        <Rect x={28} y={56} width={480} height={1} fill="#22283a" />

        {/* Active phase pill */}
        <Rect
          x={28}
          y={72}
          width={480}
          height={34}
          radius={8}
          fill="#131928"
          opacity={fade}
        />
        <Rect x={28} y={72} width={4} height={34} radius={2} fill={accent} />
        <Text
          x={44}
          y={94}
          width={452}
          font="ui"
          size={14}
          fill="#f4f6fc"
          opacity={fade}
        >
          {phaseLabels[phase]!}
        </Text>

        {/* Code editor card with active parameter highlight */}
        <Rect x={28} y={120} width={480} height={262} radius={12} fill="#0f1420" />
        <Rect
          x={34}
          y={highlightY}
          width={468}
          height={24}
          radius={5}
          fill={accent}
          opacity={0.18}
        />
        {codeLines.map((line, i) => (
          <Text
            x={44}
            y={146 + i * 26}
            width={452}
            font="monospace"
            size={13}
            fill={i === highlightLine ? "#ffffff" : i === 8 ? accent : "#9da7c2"}
          >
            {line}
          </Text>
        ))}

        {/* Real-time parameter meters */}
        <Meter
          y={404}
          label="metalness"
          valueText={metalness.toFixed(2)}
          ratio={metalness}
          active={phase === 0}
          accent={accent}
        />
        <Meter
          y={448}
          label="roughness"
          valueText={roughness.toFixed(2)}
          ratio={roughness}
          active={phase === 0}
          accent={accent}
        />
        <Meter
          y={492}
          label="transmission"
          valueText={transmission.toFixed(2)}
          ratio={transmission}
          active={phase === 1}
          accent={accent}
        />
        <Meter
          y={536}
          label="ior"
          valueText={ior.toFixed(2)}
          ratio={(ior - 1.0) / 1.0}
          active={phase === 1}
          accent={accent}
        />
        <Meter
          y={580}
          label="lightTemp / fov"
          valueText={`${kelvin}K`}
          ratio={lightBlend}
          active={phase === 2}
          accent={accent}
        />

        {/* Engine footer badge */}
        <Rect x={28} y={634} width={480} height={58} radius={10} fill="#121726" />
        <Text x={44} y={659} width={448} font="ui" size={14} fill="#eef1fa">
          FrameRT · Code-to-Cinema
        </Text>
        <Text x={44} y={681} width={448} font="monospace" size={12} fill="#8b94ad">
          Zero Chromium · Zero Blender · wgpu 31 + ThreeRT HWRT
        </Text>

        {/* Subtle corner telemetry over the right 3D viewport */}
        <Rect
          x={968}
          y={24}
          width={288}
          height={34}
          radius={8}
          fill="#0b0e16"
          opacity={0.74}
        />
        <Text
          x={980}
          y={46}
          width={264}
          align="right"
          font="monospace"
          size={13}
          fill="#e2e8f8"
        >
          {`ThreeRT ${renderMode.toUpperCase()} · ${variables.spp} SPP`}
        </Text>

        {/* Bottom progress bar spanning the 3D viewport */}
        <Rect x={560} y={692} width={696} height={4} radius={2} fill="#252c40" />
        <Rect
          x={560}
          y={692}
          width={Math.max(6, Math.round((696 * (frame + 1)) / 300))}
          height={4}
          radius={2}
          fill={accent}
        />
      </>
    );
  },
});
