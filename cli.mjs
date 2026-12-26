#!/usr/bin/env node
import { resolveAssets, audioArgs } from "./assets.mjs";
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { pipeline } from "node:stream/promises";
import { link, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const emit = (data) => console.log(JSON.stringify(data));
const binary = fileURLToPath(
  new URL("./target/debug/framert-render", import.meta.url),
);
const valid = (n, max) => Number.isSafeInteger(n) && n > 0 && n <= max;

async function loadProject(file) {
  const result = await build({
    entryPoints: [file],
    bundle: true,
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
  return { ...video, assets: await resolveAssets(file, video) };
}

function* packets(video, start, count) {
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

async function encode(video, at, out) {
  const { width, height, fps, frames } = video;
  const still = at !== undefined;
  const temp = out + "." + randomUUID() + (still ? ".png" : ".mp4");
  const args = [
    "-v",
    "error",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    width + "x" + height,
    "-framerate",
    fps.join("/"),
    "-i",
    "pipe:0",
    ...(!still ? audioArgs(video) : []),
    ...(still
      ? ["-frames:v", "1", "-update", "1"]
      : [
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-crf",
          "16",
          "-movflags",
          "+faststart",
        ]),
    temp,
  ];
  const renderer = spawn(binary, [], { stdio: ["pipe", "pipe", "inherit"] });
  const encoder = spawn("ffmpeg", args, {
    stdio: ["pipe", "ignore", "inherit"],
  });
  const wait = (child, name) =>
    new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(Error(name + " exited " + code)),
      );
    });
  const tasks = [
    wait(renderer, "wgpu"),
    wait(encoder, "ffmpeg"),
    pipeline(packets(video, at ?? 0, still ? 1 : frames), renderer.stdin),
    pipeline(renderer.stdout, encoder.stdin),
  ];
  try {
    await Promise.all(tasks);
    await link(temp, out);
  } finally {
    renderer.kill();
    encoder.kill();
    await Promise.allSettled(tasks);
    await unlink(temp).catch(() => {});
  }
}

async function main() {
  const {
    positionals: [cmd, file, ...extra],
    values: { out, at },
  } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      at: { type: "string" },
      json: { type: "boolean" },
    },
  });
  if (!["inspect", "frame", "render"].includes(cmd) || !file || extra.length)
    throw Error(
      "Usage: framert inspect|frame|render <entry.tsx> [--at N] [--out path]",
    );
  const video = await loadProject(file);
  const { width, height, fps, frames } = video;
  if (cmd === "inspect")
    return emit({
      width,
      height,
      fps,
      frames,
      ...(video.assets.manifest.length
        ? { assets: video.assets.manifest }
        : {}),
      duration: (frames * fps[1]) / fps[0],
    });
  const still = cmd === "frame";
  if (
    still
      ? !/^\d+$/.test(at) || Number(at) >= frames
      : at !== undefined || width % 2 || height % 2
  )
    throw Error(
      still
        ? "Invalid frame index"
        : "MP4 requires even dimensions and no --at",
    );
  if (!out?.endsWith(still ? ".png" : ".mp4"))
    throw Error("Invalid output extension");
  await encode(video, still ? Number(at) : undefined, out);
  emit({ type: "complete", out, frames: still ? 1 : frames });
}
main().catch((e) => {
  emit({
    type: "error",
    code: e.code ?? "PROJECT_ERROR",
    asset: e.asset,
    message: e.message,
  });
  process.exitCode = 1;
});
