import { resolveAssets } from "./assets.mjs";
import { build } from "esbuild";
import { realpath } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
const valid = (n, max) => Number.isSafeInteger(n) && n > 0 && n <= max;
const presetsDir = fileURLToPath(
  new URL("./third_party/ThreeRT/presets", import.meta.url),
);

export async function loadProject(file, overrides = {}) {
  const result = await build({
    entryPoints: [file],
    bundle: true,
    metafile: true,
    write: false,
    format: "esm",
    jsx: "automatic",
    jsxImportSource: "@framert/core",
    logLevel: "silent",
    nodePaths: [fileURLToPath(new URL("./node_modules", import.meta.url))],
  });
  const url =
    "data:text/javascript;base64," +
    Buffer.from(result.outputFiles[0].contents).toString("base64");
  const { default: video } = await import(url);
  const { width, height, frames, fps, render } = video;
  if (
    !valid(width, 4096) ||
    !valid(height, 4096) ||
    !valid(frames, 1e7) ||
    !Array.isArray(fps) ||
    fps.length !== 2 ||
    !fps.every((n) => valid(n, 1e6)) ||
    typeof render !== "function"
  )
    throw Error("Invalid video metadata");
  const defaults = video.variables ?? {};
  if (!overrides || Array.isArray(overrides) || typeof overrides !== "object")
    throw Error("Expected JSON object for variables");
  for (const [key, value] of Object.entries(overrides)) {
    if (
      !Object.hasOwn(defaults, key) ||
      typeof value !== typeof defaults[key] ||
      !["number", "string", "boolean"].includes(typeof value)
    )
      throw Error("Unknown or invalid variable " + key);
  }
  const variables = Object.freeze({ ...defaults, ...overrides });
  const inputs = Object.keys(result.metafile.inputs);
  const usesThreeRT = inputs.some(
    (p) =>
      p.endsWith("packages/core/threert.ts") ||
      p.includes("third_party/ThreeRT/packages/three/"),
  );
  const assetsDir = dirname(await realpath(file));
  return {
    ...video,
    inputs,
    usesThreeRT,
    assetsDir,
    presetsDir,
    variables,
    render: (ctx) => video.render({ ...ctx, variables }),
    assets: await resolveAssets(file, video),
  };
}

export function headerPacket(video) {
  const {
    width,
    height,
    fps: [n, d],
  } = video;
  return (
    JSON.stringify({
      version: 1,
      width,
      height,
      images: video.assets.paths.images,
      videos: video.assets.paths.videos,
      fps: [n, d],
      fonts: video.assets.paths.fonts,
      ...(video.usesThreeRT
        ? {
            threert: true,
            assets_dir: video.assetsDir,
            presets_dir: video.presetsDir,
          }
        : {}),
    }) + "\n"
  );
}

export function framePacket(video, frame) {
  const [n, d] = video.fps;
  try {
    const scene = video.render({ frame, time: (frame * d) / n });
    return JSON.stringify([scene].flat(Infinity)) + "\n";
  } catch (e) {
    throw Error("Frame " + frame + ": " + e.message);
  }
}

export function* packets(video, start, count) {
  yield headerPacket(video);
  for (let frame = start; frame < start + count; frame++) {
    yield framePacket(video, frame);
  }
}

export function* frameSequencePackets(video, indices) {
  yield headerPacket(video);
  for (const frame of indices) {
    yield framePacket(video, frame);
  }
}
