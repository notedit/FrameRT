#!/usr/bin/env node
import { init, compositions, doctor, info, lint } from "./commands.mjs";
import { measureAudio, matchGain } from "./audio.mjs";
import { audioArgs } from "./assets.mjs";
import {
  loadProject,
  packets,
  frameSequencePackets,
} from "./project.mjs";
import { extname, resolve, dirname } from "node:path";
import { existsSync, statSync } from "node:fs";
import { readFile, link, unlink } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const emit = (data) => console.log(JSON.stringify(data));
function resolveBinary() {
  const exe = process.platform === "win32" ? ".exe" : "";
  const binOf = (profile) =>
    fileURLToPath(
      new URL("./target/" + profile + "/framert-render" + exe, import.meta.url),
    );
  if (process.env.FRAMERT_PROFILE) return binOf(process.env.FRAMERT_PROFILE);
  const rel = binOf("release");
  const dbg = binOf("debug");
  if (existsSync(rel) && (!existsSync(dbg) || statSync(rel).mtimeMs >= statSync(dbg).mtimeMs))
    return rel;
  return dbg;
}
const binary = resolveBinary();

const BT709_VF =
  "scale=in_color_matrix=rgb:out_color_matrix=bt709:out_range=limited,format=yuv420p";
const BT709_TAGS = [
  "-colorspace",
  "bt709",
  "-color_primaries",
  "bt709",
  "-color_trc",
  "bt709",
  "-color_range",
  "tv",
];

function mp4VideoArgs(crf, encoder = "libx264") {
  if (encoder === "h264_videotoolbox") {
    const bitrate = crf <= 12 ? "18M" : crf <= 16 ? "10M" : "4M";
    return [
      "-vf",
      BT709_VF,
      ...BT709_TAGS,
      "-c:v",
      "h264_videotoolbox",
      "-b:v",
      bitrate,
      "-movflags",
      "+faststart",
    ];
  }
  if (encoder === "h264_nvenc") {
    return [
      "-vf",
      BT709_VF,
      ...BT709_TAGS,
      "-c:v",
      "h264_nvenc",
      "-cq",
      String(crf),
      "-movflags",
      "+faststart",
    ];
  }
  if (encoder !== "libx264") {
    throw Error("Unsupported --encoder " + encoder + " (use libx264, h264_videotoolbox, or h264_nvenc)");
  }
  return [
    "-vf",
    BT709_VF,
    ...BT709_TAGS,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    String(crf),
    "-movflags",
    "+faststart",
  ];
}

async function encode(
  video,
  at,
  out,
  quality = "standard",
  encoderName = "libx264",
) {
  const { width, height, fps, frames } = video;
  const still = at !== undefined;
  const ext = extname(out);
  const crfs = { draft: 28, standard: 16, high: 12 };
  if (!Object.hasOwn(crfs, quality)) throw Error("Invalid quality");
  const crf = crfs[quality];
  const temp = resolve(out + "." + randomUUID() + ext);
  const output = {
    ".png": ["-frames:v", "1", "-update", "1"],
    ".gif": ["-an", "-loop", "0"],
    ".mp4": mp4VideoArgs(crf, encoderName),
    ".webm": [
      "-vf",
      BT709_VF,
      ...BT709_TAGS,
      "-c:v",
      "libvpx-vp9",
      "-b:v",
      "0",
      "-crf",
      String(crf + 12),
      "-pix_fmt",
      "yuv420p",
      "-cpu-used",
      "4",
    ],
  };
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
    ...(!still && ext !== ".gif"
      ? audioArgs(video, ext === ".webm" ? "libopus" : "aac")
      : []),
    ...output[ext],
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

function selectSheetFrames(total, framesOpt, countOpt) {
  if (framesOpt !== undefined) {
    const parsed = framesOpt
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        if (!/^\d+$/.test(s)) throw Error("Invalid frame index " + s);
        const n = Number(s);
        if (n >= total) throw Error("Frame index out of range: " + n);
        return n;
      });
    if (!parsed.length) throw Error("Expected at least one frame index");
    return parsed;
  }
  const count = countOpt === undefined ? Math.min(6, total) : Number(countOpt);
  if (!Number.isSafeInteger(count) || count < 1 || count > 64)
    throw Error("Invalid --count (expected 1..64)");
  if (count === 1 || total === 1) return [0];
  return Array.from({ length: count }, (_, i) =>
    Math.round((i * (total - 1)) / (count - 1)),
  );
}

async function renderSheet(video, out, { framesOpt, countOpt, colsOpt, tileWidthOpt }) {
  if (!out || extname(out) !== ".png")
    throw Error("Sheet output must be a .png path");
  const indices = selectSheetFrames(video.frames, framesOpt, countOpt);
  const cols =
    colsOpt === undefined
      ? Math.min(indices.length, Math.ceil(Math.sqrt(indices.length)))
      : Number(colsOpt);
  if (!Number.isSafeInteger(cols) || cols < 1 || cols > 16)
    throw Error("Invalid --cols");
  const rows = Math.ceil(indices.length / cols);
  const tileWidth =
    tileWidthOpt === undefined ? Math.min(480, video.width) : Number(tileWidthOpt);
  if (!Number.isSafeInteger(tileWidth) || tileWidth < 32 || tileWidth > 2048)
    throw Error("Invalid --tile-width");
  const tileHeight = Math.max(
    2,
    Math.round((video.height * tileWidth) / video.width / 2) * 2,
  );
  const temp = resolve(out + "." + randomUUID() + ".png");
  const args = [
    "-v",
    "error",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    video.width + "x" + video.height,
    "-framerate",
    "1",
    "-i",
    "pipe:0",
    "-vf",
    `scale=${tileWidth}:${tileHeight},tile=${cols}x${rows}:padding=8:margin=8:color=0x141518`,
    "-frames:v",
    "1",
    "-update",
    "1",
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
    pipeline(frameSequencePackets(video, indices), renderer.stdin),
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
  const [n, d] = video.fps;
  return {
    type: "sheet",
    out,
    cols,
    rows,
    tileWidth,
    tileHeight,
    frames: indices.map((frame, i) => ({
      frame,
      time: Number(((frame * d) / n).toFixed(4)),
      col: i % cols,
      row: Math.floor(i / cols),
    })),
  };
}

async function main() {
  const {
    positionals: [cmd, file, ...extra],
    values: {
      out,
      at,
      reference,
      vars,
      quality,
      encoder,
      frames: framesOpt,
      count: countOpt,
      cols: colsOpt,
      "tile-width": tileWidthOpt,
    },
  } = parseArgs({
    allowPositionals: true,
    options: {
      vars: { type: "string" },
      quality: { type: "string" },
      encoder: { type: "string" },
      frames: { type: "string" },
      count: { type: "string" },
      cols: { type: "string" },
      "tile-width": { type: "string" },
      reference: { type: "string" },
      out: { type: "string" },
      at: { type: "string" },
      json: { type: "boolean" },
    },
  });
  if (cmd === "batch" && file && !extra.length) {
    const jobs = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(jobs) || !jobs.length)
      throw Error("Expected non-empty job array");
    const results = jobs.map((job, index) => {
      try {
        const entry = resolve(dirname(file), job.entry),
          out = resolve(dirname(file), job.out);
        const r = spawnSync(
          process.execPath,
          [
            fileURLToPath(import.meta.url),
            "render",
            entry,
            "--out",
            out,
            "--vars",
            JSON.stringify(job.vars ?? {}),
            "--quality",
            job.quality ?? "standard",
            ...(job.encoder ? ["--encoder", job.encoder] : []),
          ],
          { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
        );
        if (r.error) throw r.error;
        return { index, ok: r.status === 0, ...JSON.parse(r.stdout) };
      } catch (e) {
        return { index, ok: false, message: e.message };
      }
    });
    if (results.some((r) => !r.ok)) process.exitCode = 1;
    return emit({ results });
  }
  if (cmd === "init" && file && !extra.length) return emit(await init(file));
  if (cmd === "compositions" && !extra.length)
    return emit(await compositions(file ?? "."));
  if (cmd === "docs") {
    const path = fileURLToPath(new URL("./README.md", import.meta.url));
    return emit({ path, markdown: await readFile(path, "utf8") });
  }
  if (cmd === "info") return emit(info());
  if (cmd === "doctor") {
    const report = doctor(binary);
    if (!report.ok) process.exitCode = 1;
    return emit(report);
  }
  if (cmd === "audio" && file && !extra.length) return emit(measureAudio(file));
  if (cmd === "normalize-audio" && reference && file && !extra.length)
    return emit(matchGain(reference, file));
  if (
    !["inspect", "lint", "frame", "sheet", "render"].includes(cmd) ||
    !file ||
    extra.length
  )
    throw Error(
      "Usage: framert inspect|lint|frame|sheet|render <entry.tsx> [--at N] [--out path]",
    );
  const video = await loadProject(
    file,
    vars === undefined ? {} : JSON.parse(vars),
  );
  if (cmd === "lint") {
    const report = lint(video);
    if (!report.ok) process.exitCode = 1;
    return emit(report);
  }
  const { width, height, fps, frames } = video;
  if (cmd === "inspect")
    return emit({
      width,
      height,
      fps,
      frames,
      ...(video.usesThreeRT ? { threert: true } : {}),
      ...(Object.keys(video.variables).length
        ? { variables: video.variables }
        : {}),
      ...(video.assets.manifest.length
        ? { assets: video.assets.manifest }
        : {}),
      duration: (frames * fps[1]) / fps[0],
    });
  if (cmd === "sheet") {
    return emit(
      await renderSheet(video, out, {
        framesOpt,
        countOpt,
        colsOpt,
        tileWidthOpt,
      }),
    );
  }
  const still = cmd === "frame";
  if (
    still
      ? !/^\d+$/.test(at) || Number(at) >= frames
      : at !== undefined || width % 2 || height % 2
  )
    throw Error(
      still
        ? "Invalid frame index"
        : "Video export requires even dimensions and no --at",
    );
  if (
    !out ||
    !(still ? [".png"] : [".mp4", ".webm", ".gif"]).includes(extname(out))
  )
    throw Error("Invalid output extension");
  await encode(video, still ? Number(at) : undefined, out, quality, encoder);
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
