import * as THREE from "three";
import {
  PathTracedRenderer,
  PMREMGenerator,
  ThreeRTSkyAtmosphere,
  ThreeRTVolume,
  attachMaterialFunction,
  type PathEngine,
  type PresetName,
  type TextureDesc,
  type MaterialDesc,
  type ObjectDesc,
  type LightDesc,
  type CameraDesc,
  type EnvironmentDesc,
  type SettingsDesc,
} from "../../third_party/ThreeRT/packages/three/src/path.ts";
import { Rect, type Shape } from "./index";

export {
  PMREMGenerator,
  ThreeRTSkyAtmosphere,
  ThreeRTVolume,
  attachMaterialFunction,
};

export type PathOp =
  | {
      op: "geometry";
      id: number;
      positions: string;
      normals: string;
      uvs: string;
      indices: string;
      groups?: string;
      colors?: string;
    }
  | { op: "texture"; id: number; desc: TextureDesc; data?: string }
  | { op: "shader"; name: string; code: string; helpers: string }
  | { op: "volume_function"; name: string; code: string; helpers: string }
  | { op: "particle_function"; name: string; code: string; helpers: string }
  | { op: "particle_data"; id: number; rows: number; data: string }
  | { op: "material"; id: number; desc: MaterialDesc }
  | { op: "object"; id: number; desc: ObjectDesc }
  | { op: "transform"; id: number; trs: number[] }
  | { op: "matrix"; id: number; elements: number[] }
  | {
      op: "instances";
      id: number;
      count: number;
      matrices?: string;
      colors?: string;
      custom_data?: string;
    }
  | { op: "visible"; id: number; visible: boolean }
  | { op: "power"; id: number; power: number }
  | { op: "custom_data"; id: number; v: [number, number, number, number] }
  | { op: "light"; id: number; desc: LightDesc }
  | { op: "camera"; id: number; desc: CameraDesc }
  | { op: "remove"; id: number }
  | { op: "environment"; desc: EnvironmentDesc }
  | { op: "settings"; desc: SettingsDesc }
  | { op: "set_rendering"; json: string };

export type PathScenePayload = {
  id: string;
  width: number;
  height: number;
  mode: "live" | "reference";
  spp: number;
  bounces: number;
  frame: number;
  time: number;
  dt: number;
  reset_history: boolean;
  ops: PathOp[];
};

function encodeView(view: ArrayBufferView): string {
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const nodeBuffer = (
    globalThis as {
      Buffer?: {
        from(
          buf: ArrayBufferLike,
          offset: number,
          len: number,
        ): { toString(enc: "base64"): string };
      };
    }
  ).Buffer;
  if (nodeBuffer) {
    return nodeBuffer
      .from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      .toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

class RecordingPathEngine implements PathEngine {
  ops: PathOp[] = [];

  geometry(
    id: number,
    positions: Float32Array,
    normals: Float32Array,
    uvs: Float32Array,
    indices: Uint32Array,
    groups?: Uint32Array | null,
    colors?: Float32Array | null,
  ): void {
    this.ops.push({
      op: "geometry",
      id,
      positions: encodeView(positions),
      normals: encodeView(normals),
      uvs: encodeView(uvs),
      indices: encodeView(indices),
      ...(groups ? { groups: encodeView(groups) } : {}),
      ...(colors ? { colors: encodeView(colors) } : {}),
    });
  }

  texture(id: number, desc: TextureDesc, data: Uint8Array | null): void {
    this.ops.push({
      op: "texture",
      id,
      desc,
      ...(data ? { data: encodeView(data) } : {}),
    });
  }

  shader(name: string, code: string, helpers: string): void {
    this.ops.push({ op: "shader", name, code, helpers });
  }

  volumeFunction(name: string, code: string, helpers: string): void {
    this.ops.push({ op: "volume_function", name, code, helpers });
  }

  particleFunction(name: string, code: string, helpers: string): void {
    this.ops.push({ op: "particle_function", name, code, helpers });
  }

  particleData(id: number, rows: number, data: Float32Array): void {
    this.ops.push({ op: "particle_data", id, rows, data: encodeView(data) });
  }

  material(id: number, desc: MaterialDesc): void {
    this.ops.push({ op: "material", id, desc });
  }

  object(id: number, desc: ObjectDesc): void {
    this.ops.push({ op: "object", id, desc });
  }

  transform(id: number, trs: Float32Array): void {
    this.ops.push({ op: "transform", id, trs: Array.from(trs) });
  }

  matrix(id: number, elements: Float32Array): void {
    this.ops.push({ op: "matrix", id, elements: Array.from(elements) });
  }

  instances(
    id: number,
    count: number,
    matrices: Float32Array | null,
    colors: Float32Array | null,
    customData: Float32Array | null,
  ): void {
    this.ops.push({
      op: "instances",
      id,
      count,
      ...(matrices ? { matrices: encodeView(matrices) } : {}),
      ...(colors ? { colors: encodeView(colors) } : {}),
      ...(customData ? { custom_data: encodeView(customData) } : {}),
    });
  }

  visible(id: number, visible: boolean): void {
    this.ops.push({ op: "visible", id, visible });
  }

  power(id: number, power: number): void {
    this.ops.push({ op: "power", id, power });
  }

  customData(id: number, v: [number, number, number, number]): void {
    this.ops.push({ op: "custom_data", id, v });
  }

  light(id: number, desc: LightDesc): void {
    this.ops.push({ op: "light", id, desc });
  }

  camera(id: number, desc: CameraDesc): void {
    this.ops.push({ op: "camera", id, desc });
  }

  remove(id: number): void {
    this.ops.push({ op: "remove", id });
  }

  environment(desc: EnvironmentDesc): void {
    this.ops.push({ op: "environment", desc });
  }

  settings(desc: SettingsDesc): void {
    this.ops.push({ op: "settings", desc });
  }

  setRendering(json: string): void {
    this.ops.push({ op: "set_rendering", json });
  }
}

interface Session {
  engine: RecordingPathEngine;
  renderer: PathTracedRenderer;
  lastTime: number | null;
}

const sessions = new Map<string, Session>();

export function resetPathScenes(): void {
  for (const s of sessions.values()) s.renderer.dispose();
  sessions.clear();
}

export type PathScene3DProps = {
  /** Stable identifier so ThreeRT reuses GPU geometry/BLAS across frames. */
  id?: string;
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  x?: number;
  y?: number;
  radius?: number;
  opacity?: number;
  /** "live": fast denoised hardware path tracer; "reference": unbiased deterministic offline path tracer. */
  mode?: "live" | "reference";
  /** Samples per pixel (default: 4 for live, 16 for reference). */
  spp?: number;
  /** Maximum light bounces (default: 4). */
  bounces?: number;
  /** ThreeRT rendering preset ("cinematic" or "preview"). */
  preset?: PresetName;
  /** Optional preset overrides (bloom, vignette, tonemapper, etc.). */
  presetOverrides?: Record<string, unknown>;
  /** "three" matches Three.js toneMapping; "preset" uses ThreeRT's UE5-style post chain. */
  look?: "three" | "preset";
  toneMapping?: THREE.ToneMapping;
  toneMappingExposure?: number;
  exposureMode?: "manual" | "auto";
  /** Current frame index (used for deterministic film grain and temporal steps). */
  frame?: number;
  /** Current timeline time in seconds. */
  time?: number;
  /** Reset temporal accumulation history (useful on hard scene cuts in live mode). */
  resetHistory?: boolean;
};

export function PathScene3D({
  id = "default",
  scene,
  camera,
  width,
  height,
  x = 0,
  y = 0,
  radius = 0,
  opacity = 1,
  mode = "live",
  spp,
  bounces = 4,
  preset = "cinematic",
  presetOverrides,
  look = "three",
  toneMapping = THREE.ACESFilmicToneMapping,
  toneMappingExposure = 1.0,
  exposureMode = "manual",
  frame = 0,
  time = 0,
  resetHistory = false,
}: PathScene3DProps): Shape {
  const w = Math.round(width);
  const h = Math.round(height);
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1 || w > 4096 || h > 4096) {
    throw Error("Invalid PathScene3D dimensions");
  }
  const resolvedSpp = spp ?? (mode === "reference" ? 16 : 4);
  if (!Number.isSafeInteger(resolvedSpp) || resolvedSpp < 1 || resolvedSpp > 4096) {
    throw Error("Invalid PathScene3D spp");
  }
  if (!Number.isSafeInteger(bounces) || bounces < 1 || bounces > 32) {
    throw Error("Invalid PathScene3D bounces");
  }

  let session = sessions.get(id);
  if (!session) {
    const engine = new RecordingPathEngine();
    const renderer = new PathTracedRenderer({
      engine,
      preset,
      look,
      exposureMode,
      presetOverrides,
    });
    session = { engine, renderer, lastTime: null };
    sessions.set(id, session);
  }

  const { engine, renderer } = session;
  renderer.preset = preset;
  renderer.look = look;
  renderer.exposureMode = exposureMode;
  renderer.presetOverrides = presetOverrides;
  renderer.toneMapping = toneMapping;
  renderer.toneMappingExposure = toneMappingExposure;
  renderer.setSize(w, h, false);

  engine.ops = [];
  renderer.syncScene(scene, camera);

  // Override wall-clock time inside any emitted settings op so renders are deterministic.
  for (const op of engine.ops) {
    if (op.op === "settings") {
      op.desc = { ...op.desc, time };
    }
  }

  const dt =
    session.lastTime === null
      ? 1 / 30
      : Math.max(0, Math.min(0.25, time - session.lastTime));
  session.lastTime = time;

  return {
    ...Rect({ x, y, width: w, height: h, radius, opacity, fill: "#ffffff" }),
    path_scene: {
      id,
      width: w,
      height: h,
      mode,
      spp: resolvedSpp,
      bounces,
      frame,
      time,
      dt,
      reset_history: resetHistory,
      ops: engine.ops,
    },
  };
}
