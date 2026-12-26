import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { defineVideo, Rect, Text, tween } from "@framert/core";
import { PathScene3D, PMREMGenerator } from "@framert/core/threert";

// Authentic vanilla Three.js studio scene rendered natively via ThreeRT's hardware
// path tracer (Metal / Vulkan ray queries + studio softboxes + physical glass & metal),
// composited on the same GPU device with FrameRT's 2D motion HUD.
const scene = new THREE.Scene();
scene.name = "astra_studio";
scene.background = new THREE.Color(0x0b0e16);

const pmrem = new PMREMGenerator();
scene.environment = pmrem.fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.8;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(36, 1280 / 720, 0.1, 120);

const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.8);
keyLight.position.set(4.5, 6.8, 4.2);
keyLight.target.position.set(0, 1.0, 0);
scene.add(keyLight);
scene.add(keyLight.target);

const warmSoftbox = new THREE.RectAreaLight(0xff7e42, 16.0, 2.6, 2.8);
warmSoftbox.position.set(-3.8, 2.4, 1.8);
warmSoftbox.lookAt(0, 1.0, 0);
warmSoftbox.userData.visible = false;
scene.add(warmSoftbox);

const coolSoftbox = new THREE.RectAreaLight(0x52a8ff, 14.0, 2.6, 2.8);
coolSoftbox.position.set(3.8, 2.4, -1.6);
coolSoftbox.lookAt(0, 1.0, 0);
coolSoftbox.userData.visible = false;
scene.add(coolSoftbox);

// Polished dark studio floor that reflects the hero sculpture and neon ring.
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 30),
  new THREE.MeshStandardMaterial({
    color: 0x151a24,
    roughness: 0.14,
    metalness: 0.25,
  }),
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// Brushed titanium pedestal + glowing orange emissive ring.
const pedestal = new THREE.Mesh(
  new THREE.CylinderGeometry(1.3, 1.45, 0.22, 64),
  new THREE.MeshStandardMaterial({
    color: 0x1d2330,
    roughness: 0.26,
    metalness: 0.85,
  }),
);
pedestal.position.y = 0.11;
scene.add(pedestal);

const neonRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.33, 0.024, 20, 96),
  new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: 0xff6b3d,
    emissiveIntensity: 18.0,
    roughness: 0.2,
  }),
);
neonRing.rotation.x = Math.PI / 2;
neonRing.position.y = 0.23;
scene.add(neonRing);

// Hero centerpiece: clearcoat metallic torus knot + refractive glass core sphere.
const sculpture = new THREE.Group();
sculpture.position.y = 1.25;
scene.add(sculpture);

const knot = new THREE.Mesh(
  new THREE.TorusKnotGeometry(0.56, 0.17, 160, 28),
  new THREE.MeshPhysicalMaterial({
    color: 0xe6e8f2,
    metalness: 0.92,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  }),
);
sculpture.add(knot);

const glassOrb = new THREE.Mesh(
  new THREE.SphereGeometry(0.32, 48, 32),
  new THREE.MeshPhysicalMaterial({
    color: 0xd8f0ff,
    metalness: 0.0,
    roughness: 0.03,
    transmission: 0.94,
    ior: 1.52,
  }),
);
sculpture.add(glassOrb);

// Orbiting instanced satellites for metallic specular accents.
const satelliteCount = 12;
const satellites = new THREE.InstancedMesh(
  new THREE.OctahedronGeometry(0.11, 0),
  new THREE.MeshStandardMaterial({
    color: 0xff7b4d,
    metalness: 0.85,
    roughness: 0.18,
  }),
  satelliteCount,
);
scene.add(satellites);

const dummy = new THREE.Object3D();
const ink = "#f5f4fb";
const muted = "#a8adbf";
const accent = "#ff6b3d";

export default defineVideo({
  width: 1280,
  height: 720,
  fps: [30, 1],
  frames: 90,
  fonts: { ui: "assets/demo.otf" },
  variables: {
    mode: "live",
    spp: 4,
    title: "FrameRT",
  },
  render({ frame, time, variables }) {
    const p = frame / 90;
    const angle = p * Math.PI * 2;
    const enter = tween(frame, [0, 24], [0, 1], "easeOutCubic");

    const radius = 5.5 - 0.3 * Math.sin(angle);
    camera.position.set(
      Math.sin(angle * 0.5 - 0.35) * radius,
      2.1 + 0.24 * Math.sin(angle),
      Math.cos(angle * 0.5 - 0.35) * radius,
    );
    camera.lookAt(0, 1.05, 0);

    knot.rotation.set(0.35 + angle * 0.6, angle, 0.15 * Math.sin(angle));
    glassOrb.position.y = 0.08 * Math.sin(angle * 2);

    for (let i = 0; i < satelliteCount; i++) {
      const a = angle + (i / satelliteCount) * Math.PI * 2;
      const r = 1.65 + 0.14 * Math.sin(angle * 2 + i);
      dummy.position.set(
        Math.cos(a) * r,
        1.15 + 0.34 * Math.sin(a * 2 + angle),
        Math.sin(a) * r,
      );
      dummy.rotation.set(a, a * 1.5, 0);
      dummy.updateMatrix();
      satellites.setMatrixAt(i, dummy.matrix);
    }
    satellites.instanceMatrix.needsUpdate = true;

    const renderMode = variables.mode === "reference" ? "reference" : "live";
    const progressPct = Math.round(((frame + 1) / 90) * 100);

    return (
      <>
        <PathScene3D
          id="astra-studio"
          scene={scene}
          camera={camera}
          width={1280}
          height={720}
          mode={renderMode}
          spp={variables.spp}
          bounces={4}
          preset="cinematic"
          toneMapping={THREE.ACESFilmicToneMapping}
          toneMappingExposure={1.05}
          frame={frame}
          time={time}
        />

        {/* Top header bar — right-aligned via cosmic-text, zero manual pixel guessing */}
        <Rect x={48} y={36} width={14} height={14} radius={7} fill={accent} opacity={enter} />
        <Text x={74} y={50} font="ui" size={22} fill={ink} opacity={enter}>
          {variables.title}
        </Text>
        <Text
          x={732}
          y={49}
          width={500}
          align="right"
          font="ui"
          size={16}
          fill={muted}
          opacity={enter}
        >
          ThreeRT · Hardware Path Tracing
        </Text>
        <Rect x={48} y={68} width={1184} height={1} fill="#393e52" opacity={0.7 * enter} />

        {/* Bottom-left title card with auto-wrapped subtitle */}
        <Rect
          x={48}
          y={548}
          width={372}
          height={120}
          radius={14}
          fill="#0d1019"
          opacity={0.86 * enter}
        />
        <Text x={68} y={592} width={332} font="ui" size={32} fill={ink} opacity={enter}>
          原生光追视频引擎
        </Text>
        <Text
          x={70}
          y={624}
          width={332}
          lineHeight={22}
          font="ui"
          size={15}
          fill={accent}
          opacity={enter}
        >
          Vanilla Three.js + Hardware Path Tracing + 2D Motion HUD
        </Text>

        {/* Bottom-right telemetry card */}
        <Rect
          x={962}
          y={562}
          width={270}
          height={106}
          radius={14}
          fill="#0d1019"
          opacity={0.86 * enter}
        />
        <Text x={984} y={596} width={226} font="ui" size={16} fill={muted} opacity={enter}>
          FRAME {String(frame + 1).padStart(3, "0")} / 090
        </Text>
        <Text
          x={984}
          y={624}
          width={226}
          align="right"
          font="ui"
          size={16}
          fill={ink}
          opacity={enter}
        >
          1280 × 720 · 30 FPS
        </Text>
        <Rect x={984} y={644} width={226} height={6} radius={3} fill="#2d3247" opacity={enter} />
        <Rect
          x={984}
          y={644}
          width={Math.max(4, Math.round((226 * progressPct) / 100))}
          height={6}
          radius={3}
          fill={accent}
          opacity={enter}
        />
      </>
    );
  },
});
