#!/usr/bin/env node
import { init, compositions, doctor, info, lint } from "./commands.mjs";
import { measureAudio, matchGain } from "./audio.mjs";
import { audioArgs } from "./assets.mjs";
import { loadProject, packets } from "./project.mjs";
import { extname, resolve, dirname } from "node:path";
import { readFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { pipeline } from "node:stream/promises";
import { link, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const emit = (data) => console.log(JSON.stringify(data));
const binary = fileURLToPath(
  new URL(
    "./target/" +
      (process.env.FRAMERT_PROFILE === "release" ? "release" : "debug") +
      "/framert-render" +
      (process.platform === "win32" ? ".exe" : ""),
    import.meta.url,
  ),
);
async function encode(video, at, out, quality = "standard") {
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
    ".mp4": [
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      String(crf),
      "-movflags",
      "+faststart",
    ],
    ".webm": [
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

async function main() {
  const {
    positionals: [cmd, file, ...extra],
    values: { out, at, reference, vars, quality },
  } = parseArgs({
    allowPositionals: true,
    options: {
      vars: { type: "string" },
      quality: { type: "string" },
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
    !["inspect", "lint", "frame", "render"].includes(cmd) ||
    !file ||
    extra.length
  )
    throw Error(
      "Usage: framert inspect|frame|render <entry.tsx> [--at N] [--out path]",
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
      ...(Object.keys(video.variables).length
        ? { variables: video.variables }
        : {}),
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
        : "Video export requires even dimensions and no --at",
    );
  if (
    !out ||
    !(still ? [".png"] : [".mp4", ".webm", ".gif"]).includes(extname(out))
  )
    throw Error("Invalid output extension");
  await encode(video, still ? Number(at) : undefined, out, quality);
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
