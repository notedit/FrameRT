import { spawnSync, execFileSync } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  openSync,
  closeSync,
  mkdirSync,
} from "node:fs";
import { tmpdir, cpus, platform, arch } from "node:os";
import { join } from "node:path";
import { loadProject, packets } from "../project.mjs";

const repeats = Number(process.argv[2] ?? 5);
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 100)
  throw Error("Use npm run bench -- 5");
const scene = process.argv[3] ?? "examples/intro.tsx";
const video = await loadProject(scene);
const { width, height, fps, frames } = video;
if (width * height * frames * 4 > 4 * 1024 ** 3)
  throw Error(
    "Benchmark needs more than 4 GiB raw scratch space. Use a shorter scene.",
  );
const root = mkdtempSync(join(tmpdir(), "framert-"));
const raw = join(root, "frames.rgba");
let adapter;
function measure(cmd, args, options = {}) {
  const t = performance.now();
  const r = spawnSync(cmd, args, {
    env: { ...process.env, FRAMERT_PROFILE: "release" },
    ...options,
  });
  const ms = performance.now() - t;
  if (r.status !== 0) throw r.error ?? Error(String(r.stderr));
  adapter = String(r.stderr).match(/^wgpu: (.*)$/m)?.[1] ?? adapter;
  return Math.round(ms);
}
function summarize(times) {
  const sorted = times.slice().sort((a, b) => a - b);
  const medianMs =
    (sorted[Math.floor((times.length - 1) / 2)] +
      sorted[Math.floor(times.length / 2)]) /
    2;
  return {
    timesMs: times,
    medianMs,
    fps: Number(((frames * 1000) / medianMs).toFixed(2)),
  };
}
try {
  const input = Array.from(packets(video, 0, frames)).join("");
  const native = join(
    "target",
    "release",
    "framert-render" + (platform() === "win32" ? ".exe" : ""),
  );
  const fd = openSync(raw, "w");
  try {
    measure(native, [], { input, stdio: ["pipe", fd, "pipe"] });
  } finally {
    closeSync(fd);
  }
  const render = [],
    encode = [],
    total = [];
  for (let i = 0; i < repeats; i++) {
    console.error("Run", i + 1, "/", repeats);
    render.push(
      measure(native, [], { input, stdio: ["pipe", "ignore", "pipe"] }),
    );
    encode.push(
      measure("ffmpeg", [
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
        raw,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "16",
        "-f",
        "null",
        "-",
      ]),
    );
    const movie = join(root, i + ".mp4");
    total.push(
      measure(process.execPath, ["cli.mjs", "render", scene, "--out", movie]),
    );
    const count = execFileSync("ffprobe", [
      "-v",
      "error",
      "-count_frames",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=nb_read_frames",
      "-of",
      "csv=p=0",
      movie,
    ]);
    if (Number(count) !== frames) throw Error("Frame count mismatch");
  }
  const result = {
    timestamp: new Date().toISOString(),
    platform: platform(),
    arch: arch(),
    cpu: cpus()[0]?.model,
    node: process.version,
    ffmpeg: execFileSync("ffmpeg", ["-version"], { encoding: "utf8" }).split(
      "\n",
    )[0],
    adapter,
    scene,
    width,
    height,
    fps,
    frames,
    repeats,
    profile: "release",
    render: summarize(render),
    encode: summarize(encode),
    endToEnd: summarize(total),
  };
  mkdirSync("out", { recursive: true });
  const report = JSON.stringify(result, null, 2);
  writeFileSync("out/benchmark.json", report + "\n");
  console.log(report);
} finally {
  rmSync(root, { recursive: true, force: true });
}
