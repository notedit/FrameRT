import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (...args) =>
  JSON.parse(execFileSync(process.execPath, ["cli.mjs", ...args]));

function renderRgb(dir, body, width = 200, height = 100) {
  const entry = join(dir, "text.tsx");
  const out = join(dir, "out.png");
  writeFileSync(
    entry,
    `import { Text } from "@framert/core";
export default {
  width: ${width},
  height: ${height},
  fps: [30, 1],
  frames: 1,
  render() { return <>${body}</>; }
};`,
  );
  run("frame", entry, "--at", "0", "--out", out);
  const raw = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    out,
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
  return { raw, entry };
}

function litCentroidX(raw, width, height, yMin = 0, yMax = height) {
  let sumX = 0;
  let count = 0;
  for (let y = yMin; y < yMax; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      if (raw[i] > 100 || raw[i + 1] > 100 || raw[i + 2] > 100) {
        sumX += x;
        count++;
      }
    }
  }
  return { count, meanX: count ? sumX / count : -1 };
}

test("cosmic-text supports system font fallback, alignment, and automatic word wrapping", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framert-text-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // 1. Center and right alignment without declaring any custom font file.
  const { raw: aligned } = renderRgb(
    dir,
    `<Text x={0} y={28} width={200} align="center" size={20} fill="#ff0000">HI</Text>
     <Text x={0} y={68} width={200} align="right" size={20} fill="#00ff00">HI</Text>`,
    200,
    90,
  );
  const top = litCentroidX(aligned, 200, 90, 0, 40);
  const bot = litCentroidX(aligned, 200, 90, 45, 85);
  assert.ok(top.count > 20, "expected centered glyphs");
  assert.ok(Math.abs(top.meanX - 100) < 15, `expected centered meanX ~100, got ${top.meanX}`);
  assert.ok(bot.count > 20, "expected right-aligned glyphs");
  assert.ok(bot.meanX > 165, `expected right-aligned meanX >165, got ${bot.meanX}`);

  // 2. Automatic wrapping splits long text onto multiple vertical bands.
  const dir2 = mkdtempSync(join(tmpdir(), "framert-wrap-"));
  t.after(() => rmSync(dir2, { recursive: true, force: true }));
  const { raw: wrapped } = renderRgb(
    dir2,
    `<Text x={10} y={24} width={90} lineHeight={26} size={20} fill="#ffffff">FrameRT Native Path Tracing</Text>`,
    120,
    120,
  );
  const line1 = litCentroidX(wrapped, 120, 120, 4, 30);
  const line2 = litCentroidX(wrapped, 120, 120, 32, 60);
  assert.ok(line1.count > 20, "expected pixels on first wrapped line");
  assert.ok(line2.count > 20, "expected pixels on second wrapped line");

  // 3. Lint warns on overlapping text boxes without failing valid generic fonts.
  const dir3 = mkdtempSync(join(tmpdir(), "framert-lint-text-"));
  t.after(() => rmSync(dir3, { recursive: true, force: true }));
  const entry = join(dir3, "overlap.tsx");
  writeFileSync(
    entry,
    `import { Text } from "@framert/core";
export default {
  width: 200, height: 100, fps: [30, 1], frames: 1,
  render() {
    return <>
      <Text x={20} y={40} width={120} size={24}>Title A</Text>
      <Text x={30} y={44} width={120} size={24}>Title B</Text>
    </>;
  }
};`,
  );
  const report = run("lint", entry);
  assert.equal(report.ok, true);
  assert.ok(
    report.diagnostics.some((d) => d.code === "TEXT_OVERLAP"),
    "expected TEXT_OVERLAP warning",
  );
});
