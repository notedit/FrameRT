import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("out", { recursive: true });
const dir = mkdtempSync("out/product-");
const source = "examples/product.tsx";
const cli = (command, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, ["cli.mjs", command, source, ...args]),
  );
const frames = [0, 119, 120, 329, 330, 449];
for (const frame of frames)
  cli("frame", "--at", String(frame), "--out", dir + "/" + frame + ".png");
const movie = dir + "/product.mp4";
cli("render", "--out", movie);
const { streams } = JSON.parse(
  execFileSync("ffprobe", [
    "-v",
    "error",
    "-count_frames",
    "-show_streams",
    "-of",
    "json",
    movie,
  ]),
);
const [v, a] = streams;
assert.deepEqual(
  [
    v.width,
    v.height,
    v.nb_read_frames,
    v.r_frame_rate,
    v.codec_name,
    a.codec_name,
  ],
  [1920, 1080, "450", "30/1", "h264", "aac"],
);
for (const s of streams) assert.ok(Math.abs(Number(s.duration) - 15) < 1 / 30);
const pcm = execFileSync(
  "ffmpeg",
  ["-v", "error", "-i", movie, "-ac", "1", "-f", "s16le", "-"],
  { maxBuffer: 2e6 },
);
for (const second of [4, 11]) {
  let i = (second - 1) * 48000;
  while (i < pcm.length / 2 && Math.abs(pcm.readInt16LE(2 * i)) < 500) i++;
  assert.ok(Math.abs(i - second * 48000) < 1600);
}
console.log(JSON.stringify({ dir, movie, frames, verified: true }));
