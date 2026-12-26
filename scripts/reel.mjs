import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
mkdirSync("out", { recursive: true });
const dir = mkdtempSync("out/reel-");
const entry = resolve("examples/reel.tsx");
const jobs = join(dir, "jobs.json");
const variants = [
  { out: "original.mp4" },
  {
    out: "mint.webm",
    vars: { accent: "#6af5bf", title: "Studio" },
    quality: "draft",
  },
  { out: "loop.gif" },
].map((job) => ({ ...job, entry }));
writeFileSync(jobs, JSON.stringify(variants));
const run = (...args) =>
  JSON.parse(execFileSync(process.execPath, ["cli.mjs", ...args]));
assert.ok(run("lint", entry).ok);
for (const i of [12, 30, 61])
  run("frame", entry, "--at", String(i), "--out", join(dir, i + ".png"));
const { results } = run("batch", jobs);
for (const [i, job] of results.entries()) {
  assert.ok(job.ok);
  const { streams } = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-count_frames",
      "-show_streams",
      "-of",
      "json",
      job.out,
    ]),
  );
  assert.equal(streams[0].nb_read_frames, "96");
  assert.deepEqual(
    streams.map((s) => s.codec_name),
    [["h264", "aac"], ["vp9", "opus"], ["gif"]][i],
  );
}
console.log(JSON.stringify({ dir, results }));
