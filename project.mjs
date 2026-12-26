import { resolveAssets } from "./assets.mjs";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const valid = (n, max) => Number.isSafeInteger(n) && n > 0 && n <= max;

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
  return {
    ...video,
    inputs: Object.keys(result.metafile.inputs),
    variables,
    render: (ctx) => video.render({ ...ctx, variables }),
    assets: await resolveAssets(file, video),
  };
}

export function* packets(video, start, count) {
  const {
    width,
    height,
    fps: [n, d],
  } = video;
  yield JSON.stringify({
    version: 1,
    width,
    height,
    images: video.assets.paths.images,
    videos: video.assets.paths.videos,
    fps: [n, d],
    fonts: video.assets.paths.fonts,
  }) + "\n";
  for (let frame = start; frame < start + count; frame++) {
    try {
      const scene = video.render({ frame, time: (frame * d) / n });
      yield JSON.stringify([scene].flat(Infinity)) + "\n";
    } catch (e) {
      throw Error("Frame " + frame + ": " + e.message);
    }
  }
}
