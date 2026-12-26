import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (...args) =>
  JSON.parse(execFileSync(process.execPath, ["cli.mjs", ...args]));

function decodeRgb(file) {
  return execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    file,
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
}

function makeScene(dir) {
  const entry = join(dir, "pt.tsx");
  writeFileSync(
    entry,
    `
import * as THREE from "three";
import { Rect } from "@framert/core";
import { PathScene3D } from "@framert/core/threert";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101828);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 40);
camera.position.set(0, 1.1, 4.2);
camera.lookAt(0, 0, 0);

const light = new THREE.DirectionalLight(0xffffff, 4.0);
light.position.set(3, 5, 4);
scene.add(light);

const sphere = new THREE.Mesh(
  new THREE.SphereGeometry(0.95, 32, 24),
  new THREE.MeshStandardMaterial({ color: 0xff5a36, roughness: 0.3, metalness: 0.2 }),
);
scene.add(sphere);

export default {
  width: 128,
  height: 128,
  fps: [30, 1],
  frames: 6,
  variables: { mode: "live", spp: 2 },
  render({ frame, time, variables }) {
    sphere.position.x = (frame - 2.5) * 0.25;
    return (
      <>
        <PathScene3D
          id="pt-test"
          scene={scene}
          camera={camera}
          width={128}
          height={128}
          mode={variables.mode === "reference" ? "reference" : "live"}
          spp={variables.spp}
          bounces={2}
          frame={frame}
          time={time}
        />
        <Rect x={4} y={4} width={20} height={12} fill="#00ff00" />
      </>
    );
  },
};
`,
  );
  return entry;
}

test(
  "ThreeRT native path tracer renders live + reference modes with 2D HUD and contact sheet",
  { timeout: 60000 },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), "framert-threert-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const entry = makeScene(dir);

    const meta = run("inspect", entry);
    assert.equal(meta.threert, true);
    assert.equal(run("lint", entry).ok, true);

    // 1. Live zero-copy GPU path-traced frame + 2D overlay.
    const livePng = join(dir, "live.png");
    run("frame", entry, "--at", "2", "--out", livePng);
    const liveRgb = decodeRgb(livePng);
    assert.equal(liveRgb.length, 128 * 128 * 3);
    // Green 2D HUD rect at (10, 8)
    const hud = (8 * 128 + 10) * 3;
    assert.ok(liveRgb[hud] < 20 && liveRgb[hud + 1] > 230 && liveRgb[hud + 2] < 20);
    // Warm orange lit sphere near center (64, 64)
    const mid = (64 * 128 + 64) * 3;
    assert.ok(
      liveRgb[mid] > 80 && liveRgb[mid] > liveRgb[mid + 2] + 30,
      `expected warm lit sphere at center, got rgb(${liveRgb[mid]},${liveRgb[mid + 1]},${liveRgb[mid + 2]})`,
    );

    // 2. Reference unbiased offline path tracer is deterministic across runs.
    const refA = join(dir, "ref-a.png");
    const refB = join(dir, "ref-b.png");
    const refVars = JSON.stringify({ mode: "reference", spp: 4 });
    run("frame", entry, "--at", "3", "--vars", refVars, "--out", refA);
    run("frame", entry, "--at", "3", "--vars", refVars, "--out", refB);
    assert.deepEqual(decodeRgb(refA), decodeRgb(refB));

    // 3. Contact sheet generates multi-frame PNG + JSON grid manifest.
    const sheetPng = join(dir, "sheet.png");
    const sheet = run(
      "sheet",
      entry,
      "--frames",
      "0,2,4,5",
      "--cols",
      "2",
      "--tile-width",
      "64",
      "--out",
      sheetPng,
    );
    assert.equal(sheet.type, "sheet");
    assert.equal(sheet.cols, 2);
    assert.equal(sheet.rows, 2);
    assert.deepEqual(
      sheet.frames.map((f) => f.frame),
      [0, 2, 4, 5],
    );
    const [sheetStream] = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-of",
        "json",
        sheetPng,
      ]),
    ).streams;
    assert.equal(sheetStream.width, 64 * 2 + 8 * 3);
    assert.equal(sheetStream.height, 64 * 2 + 8 * 3);
  },
);
