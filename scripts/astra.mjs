import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

mkdirSync("out", { recursive: true });
const dir = mkdtempSync("out/astra-");
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ["cli.mjs", ...args]));

const meta = cli("inspect", "examples/astra-studio.tsx");
assert.equal(meta.threert, true);
assert.equal(meta.frames, 90);

const lint = cli("lint", "examples/astra-studio.tsx");
assert.equal(lint.ok, true);

const sheetPath = join(dir, "sheet.png");
const sheet = cli(
  "sheet",
  "examples/astra-studio.tsx",
  "--count",
  "6",
  "--cols",
  "3",
  "--tile-width",
  "426",
  "--out",
  sheetPath,
);
assert.equal(sheet.type, "sheet");
assert.equal(sheet.frames.length, 6);

const stillPath = join(dir, "frame-45.png");
cli(
  "frame",
  "examples/astra-studio.tsx",
  "--at",
  "45",
  "--vars",
  JSON.stringify({ mode: "reference", spp: 32 }),
  "--out",
  stillPath,
);

const movie = join(dir, "astra-studio.mp4");
cli(
  "render",
  "examples/astra-studio.tsx",
  "--vars",
  JSON.stringify({ mode: "live", spp: 2 }),
  "--out",
  movie,
);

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
assert.equal(stream.codec_name, "h264");
assert.equal(stream.nb_read_frames, "90");
assert.equal(stream.color_space, "bt709");
assert.equal(stream.color_range, "tv");

console.log(JSON.stringify({ dir, sheet: sheetPath, still: stillPath, movie }, null, 2));
