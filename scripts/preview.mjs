// Cached playback uses the actual exported frames and audio.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseArgs } from "node:util";
const {
  positionals: [entry, ...extra],
  values: { at },
} = parseArgs({
  allowPositionals: true,
  options: { at: { type: "string", default: "0" } },
});
if (!entry || extra.length || !/^\d+$/.test(at))
  throw Error("Usage: npm run preview -- examples/product.tsx --at 120");
function run(cmd, args, stdio) {
  const r = spawnSync(cmd, args, { stdio });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(cmd + " exited " + r.status);
  return r.stdout;
}
const inspect = JSON.parse(
  run(
    process.execPath,
    ["cli.mjs", "inspect", entry],
    ["ignore", "pipe", "inherit"],
  ),
);
if (Number(at) >= inspect.frames) throw Error("Invalid frame index");
const seconds = (Number(at) * inspect.fps[1]) / inspect.fps[0];
const temp = mkdtempSync(join(tmpdir(), "framert-preview-"));
try {
  const movie = join(temp, "preview.mp4");
  run(
    process.execPath,
    ["cli.mjs", "render", entry, "--out", movie],
    "inherit",
  );
  run(
    "ffplay",
    [
      "-v",
      "error",
      "-autoexit",
      "-window_title",
      "FrameRT | " + entry,
      "-sync",
      "audio",
      "-ss",
      String(seconds),
      movie,
    ],
    "inherit",
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
