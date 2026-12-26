import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
mkdirSync("out", { recursive: true });
const dir = mkdtempSync("out/hybrid-");
const cli = (cmd, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, [
      "cli.mjs",
      cmd,
      "examples/hybrid.tsx",
      ...args,
    ]),
  );
const movie = join(dir, "hybrid.mp4");
assert.equal(cli("lint").ok, true);
cli("render", "--out", movie);
const [stream] = JSON.parse(
  execFileSync("ffprobe", [
    "-v",
    "error",
    "-count_frames",
    "-show_streams",
    "-of",
    "json",
    movie,
  ]),
).streams;
assert.deepEqual(
  [
    stream.codec_name,
    stream.width,
    stream.height,
    stream.nb_read_frames,
    stream.r_frame_rate,
  ],
  ["h264", 1280, 720, "120", "30/1"],
);
const decode = (file, index) =>
  execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      file,
      "-vf",
      "select=eq(n\\," + index + ")",
      "-frames:v",
      "1",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 4 << 20 },
  );
const checks = [];
for (const i of [60, 0, 119, 30]) {
  const file = join(dir, i + ".png");
  cli("frame", "--at", String(i), "--out", file);
  const still = decode(file, 0),
    encoded = decode(movie, i);
  assert.equal(still.length, 1280 * 720 * 3);
  assert.equal(encoded.length, still.length);
  function mae(left, top, width, height) {
    let sum = 0;
    for (let y = top; y < top + height; y++)
      for (let x = left * 3; x < (left + width) * 3; x++) {
        const k = y * 3840 + x;
        sum += Math.abs(still[k] - encoded[k]);
      }
    return sum / (width * height * 3);
  }
  const mesh = mae(580, 130, 460, 330),
    panel = mae(933, 477, 270, 102);
  assert.ok(mesh < 6 && panel < 8, "excessive H.264 pixel difference");
  const filled = Array.from(
    { length: 230 },
    (_, x) => still[(545 * 1280 + 953 + x) * 3],
  ).filter((v) => v > 200).length;
  const expected = Math.max(
    1,
    Math.round(115 * (1 - Math.cos((i * Math.PI) / 60))),
  );
  assert.ok(Math.abs(filled - expected) <= 2);
  checks.push({ frame: i, meshMAE: mesh, panelMAE: panel, barPixels: filled });
}
console.log(JSON.stringify({ movie, checks }));
