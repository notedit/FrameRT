import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (...args) =>
  JSON.parse(execFileSync(process.execPath, ["cli.mjs", ...args]));
const intro = "examples/intro.tsx";
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "framert-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("inspect metadata and reject out-of-range frames", () => {
  assert.deepEqual(run("inspect", intro), {
    width: 1280,
    height: 720,
    fps: [30, 1],
    frames: 90,
    duration: 3,
  });
  const result = spawnSync(process.execPath, [
    "cli.mjs",
    "frame",
    intro,
    "--at",
    "90",
    "--out",
    "invalid.png",
  ]);
  assert.equal(result.status, 1);
  assert.match(JSON.parse(result.stdout).message, /frame index/);
});

test("strip row padding, preserve layer order and blend in linear light", () => {
  const rect = {
    x: 0,
    y: 0,
    width: 66,
    height: 10,
    fill: "#ffffff",
    radius: 0,
    opacity: 0.5,
  };
  const input = [
    { version: 1, width: 66, height: 10 },
    [rect, { ...rect, width: 1, fill: "#ff0000", opacity: 1 }],
    [],
  ]
    .map((x) => JSON.stringify(x))
    .join("\n");
  const data = execFileSync("target/debug/framert-render", { input });
  assert.equal(data.length, 66 * 10 * 4 * 2);
  for (let y = 0; y < 10; y++) {
    const i = y * 66 * 4;
    assert.deepEqual([...data.subarray(i, i + 4)], [255, 0, 0, 255]);
    assert.ok(Math.abs(data[i + 4] - 188) <= 1);
  }
  assert.deepEqual([...data.subarray(-4)], [0, 0, 0, 255]);
});

test("do not replace existing files", (t) => {
  const out = join(temp(t), "existing.png");
  writeFileSync(out, "original");
  const result = spawnSync(process.execPath, [
    "cli.mjs",
    "frame",
    intro,
    "--at",
    "0",
    "--out",
    out,
  ]);
  assert.notEqual(result.status, 0);
  assert.equal(readFileSync(out, "utf8"), "original");
});

test("decode MP4 and compare marker positions with direct PNG renders", (t) => {
  const dir = temp(t);
  const movie = join(dir, "movie.mp4");
  run("render", intro, "--out", movie);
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
  assert.equal(stream.nb_read_frames, "90");
  assert.equal(stream.r_frame_rate, "30/1");
  assert.equal(stream.codec_name, "h264");
  assert.equal(Number(stream.duration), 3);
  for (const i of [0, 45, 89]) {
    const png = join(dir, i + ".png");
    run("frame", intro, "--at", String(i), "--out", png);
    for (const file of [png, movie]) {
      const pixels = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-i",
        file,
        "-vf",
        "select=eq(n\\," +
          (file === png ? 0 : i) +
          "),format=rgb24,crop=1280:1:0:654",
        "-frames:v",
        "1",
        "-f",
        "rawvideo",
        "-",
      ]);
      const xs = [];
      for (let x = 0; x < 1280; x++) if (pixels[x * 3 + 1] > 155) xs.push(x);
      assert.ok(Math.abs(xs[0] - (80 + (1064 * i) / 89)) < 2);
      assert.ok(Math.abs(xs.length - 56) < 3);
    }
  }
});
test("asset hashes, missing files and root boundaries", (t) => {
  const dir = temp(t),
    entry = join(dir, "scene.tsx");
  const scene = (src) =>
    writeFileSync(
      entry,
      `export default {width:10,height:10,frames:3,fps:[30,1],images:{hero:${JSON.stringify(src)}},render(){return []}}`,
    );
  scene("hero.png");
  const failure = () =>
    JSON.parse(
      spawnSync(process.execPath, ["cli.mjs", "inspect", entry]).stdout,
    ).code;
  assert.equal(failure(), "ASSET_MISSING");
  writeFileSync(join(dir, "hero.png"), "abc");
  assert.equal(
    run("inspect", entry).assets[0].sha256,
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  scene("../");
  assert.equal(failure(), "ASSET_OUTSIDE_ROOT");
});

test("WAV resamples, starts at frame 5, and pads with silence", (t) => {
  const dir = temp(t),
    file = join(dir, "voice.tsx"),
    out = join(dir, "out.mp4");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:sample_rate=22050:duration=0.2",
    join(dir, "input.wav"),
  ]);
  writeFileSync(
    file,
    `export default {width:32,height:32,fps:[10,1],frames:10,audio:[{src:'input.wav',start:5,gain:0.5}],render(){return []}}`,
  );
  run("render", file, "--out", out);
  const streams = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      out,
    ]),
  ).streams;
  assert.equal(streams[0].nb_frames, "10");
  assert.equal(streams[1].codec_name, "aac");
  assert.equal(streams[1].sample_rate, "48000");
  assert.ok(Math.abs(Number(streams[1].duration) - 1) < 0.025);
  const pcm = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    out,
    "-f",
    "s16le",
    "-",
  ]);
  const peak = (a, b) => {
    let max = 0;
    for (let i = a; i < b; i++)
      max = Math.max(max, Math.abs(pcm.readInt16LE(i * 2)));
    return max;
  };
  assert.ok(
    peak(0, 23000) < 100 &&
      peak(25000, 32000) > 1500 &&
      peak(25000, 32000) < 2800 &&
      peak(35000, 47000) < 100,
  );
});
function renderPixels(dir, scene, config = "") {
  const entry = join(dir, "project.tsx"),
    out = join(dir, "still.png");
  writeFileSync(
    entry,
    `import * as RT from "@framert/core"
 export default {width:128,height:64,frames:1,fps:[30,1],${config}render(){return <>${scene}</>}}`,
  );
  run("frame", entry, "--at", "0", "--out", out);
  const pixels = execFileSync("ffmpeg", [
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
  return (x, y) =>
    Array.from(pixels.subarray((y * 128 + x) * 3, (y * 128 + x) * 3 + 3));
}
test("image scaling, opacity and ordered batches", (t) => {
  const dir = temp(t);
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=white:s=8x8",
    "-vf",
    "format=rgb24,lutrgb=r=255:g=255:b=255",
    "-frames:v",
    "1",
    join(dir, "tile.png"),
  ]);
  const rgb = renderPixels(
    dir,
    `<RT.Image src="tile" width={100} height={50} opacity={0.5}/>
 <RT.Rect width={24} height={64} fill="#00ff00"/>
 <RT.Image src="tile" width={8} height={8}/>`,
    'images:{tile:"tile.png"},',
  );
  assert.deepEqual(rgb(1, 1), [255, 255, 255]);
  assert.deepEqual(rgb(18, 4), [0, 255, 0]);
  assert.ok(Math.abs(rgb(90, 40)[0] - 188) <= 1);
  assert.deepEqual(rgb(102, 40), [0, 0, 0]);
});

test("project font draws bilingual lines relative to baseline", (t) => {
  const dir = temp(t);
  writeFileSync(
    join(dir, "demo.otf"),
    readFileSync("examples/assets/demo.otf"),
  );
  const rgb = renderPixels(
    dir,
    '<RT.Text font="demo" size={20} y={24} fill="#ff0000">{"你好\\nFrameRT"}</RT.Text>',
    'fonts:{demo:"demo.otf"},',
  );
  for (const y of [7, 32]) {
    const pixels = Array.from({ length: 16 * 48 }, (_, i) =>
      rgb(i % 48, y + Math.floor(i / 48)),
    );
    assert.ok(pixels.filter(([r, g]) => r > 120 && g === 0).length > 50);
  }
  assert.deepEqual(rgb(5, 1), [0, 0, 0]);
});
test("SVG curve, stroke, nested clip and scissor reset", (t) => {
  const rgb = renderPixels(
    temp(t),
    `<RT.Group x={10}><RT.Clip width={40} height={64}><RT.Clip x={5} width={90} height={60}>
 <RT.Path width={100} height={60} fill="#ff0000" d="M0 0 H100 V50 Q50 60 0 50 Z"/>
 </RT.Clip></RT.Clip></RT.Group>
 <RT.Path d="M70 30 H120" width={128} height={64} strokeWidth={6} filled={false} fill="#00ff00"/>`,
  );
  assert.deepEqual(rgb(14, 20), [0, 0, 0]);
  assert.deepEqual(rgb(15, 20), [255, 0, 0]);
  assert.deepEqual(rgb(49, 53), [255, 0, 0]);
  assert.deepEqual(rgb(50, 20), [0, 0, 0]);
  assert.deepEqual(rgb(80, 30), [0, 255, 0]);
});

test("two audio tracks overlap, fade, trim and match loudness", (t) => {
  const dir = temp(t),
    file = join(dir, "two.tsx"),
    out = join(dir, "mix.mp4");
  for (const [name, gain] of [
    ["a", 1],
    ["b", 0.5],
  ])
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=500:sample_rate=48000:duration=2",
      "-af",
      "volume=" + gain,
      join(dir, name + ".wav"),
    ]);
  const report = run(
    "normalize-audio",
    join(dir, "b.wav"),
    "--reference",
    join(dir, "a.wav"),
  );
  assert.ok(Math.abs(report.gain - 2) < 0.1);
  writeFileSync(
    file,
    `export default {width:32,height:32,fps:[10,1],frames:20,audio:[{src:"a.wav",duration:10,fadeIn:2},{src:"b.wav",offset:2,start:5,duration:10,fadeOut:2}],render(){return []}}`,
  );
  run("render", file, "--out", out);
  const pcm = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    out,
    "-f",
    "s16le",
    "-",
  ]);
  const peak = (ms) =>
    Math.max(
      ...Array.from({ length: 480 }, (_, i) =>
        pcm.readInt16LE((ms * 48 + i) * 2),
      ),
    );
  assert.ok(
    peak(20) < 1000 &&
      peak(400) > 3500 &&
      peak(750) > 5400 &&
      peak(1100) > 1600 &&
      peak(1480) < 600 &&
      peak(1800) < 100,
  );
  assert.ok(
    run("audio", out).silence.some((s) => s.start > 1.4 && s.start < 1.6),
  );
});

test("seek and export sample identical video frames with offset, opacity and overlays", (t) => {
  const dir = temp(t),
    entry = join(dir, "video.tsx"),
    out = join(dir, "out.mp4"),
    still = join(dir, "frame.png");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=red:s=64x64:r=10:d=0.5",
    "-f",
    "lavfi",
    "-i",
    "color=blue:s=64x64:r=10:d=0.5",
    "-filter_complex",
    "[0:v][1:v]concat=n=2:v=1:a=0",
    "-c:v",
    "libx264",
    join(dir, "input.mp4"),
  ]);
  writeFileSync(
    entry,
    `import {Video,Rect} from "@framert/core"
 export default {width:64,height:64,frames:6,fps:[10,1],videos:{a:"input.mp4"},render({frame}){return <><Video frame={frame} offset={2} width={64} height={64} opacity={0.5} src="a"/><Rect width={16} height={16} fill="#00ff00"/></>}}`,
  );
  run("render", entry, "--out", out);
  run("frame", entry, "--at", "3", "--out", still);
  const rgb = (file) =>
    execFileSync("ffmpeg", [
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
  const movie = rgb(out),
    png = rgb(still),
    stride = 64 * 64 * 3,
    mid = (64 * 32 + 32) * 3;
  assert.equal(movie.length, stride * 6);
  assert.ok(movie[stride * 2 + mid] > 165 && movie[stride * 2 + mid + 2] < 20);
  assert.ok(png[mid + 2] > 165 && png[mid + 2] < 200 && png[1] > 240);
  assert.ok(Math.abs(movie[stride * 3 + mid + 2] - png[mid + 2]) < 8);
});

test("agent scaffold, environment check, discovery and frame diagnostics", (t) => {
  const dir = temp(t);
  const { file } = run("init", dir);
  assert.deepEqual(run("compositions", dir).entries, [file]);
  assert.equal(run("doctor").ok, true);
  assert.equal(run("info").node, process.version);
  assert.equal(run("lint", file).errors, 0);
  run("frame", file, "--at", "4", "--out", join(dir, "check.png"));
  writeFileSync(
    file,
    `import {Image} from '@framert/core'
 export default {width:8,height:8,fps:[30,1],frames:2,render({frame}){return frame?<Image x={9} width={3} height={3} src="missing"/>:[]}}`,
  );
  const r = spawnSync(process.execPath, ["cli.mjs", "lint", file]);
  assert.equal(r.status, 1);
  const report = JSON.parse(r.stdout);
  assert.deepEqual(
    report.diagnostics.map((d) => d.code),
    ["UNDECLARED_ASSET", "OFF_CANVAS"],
  );
  assert.equal(report.diagnostics[0].frame, 1);
});

test("batch isolates invalid variables and emits distinct WebM and GIF variants", (t) => {
  const dir = temp(t),
    manifest = join(dir, "jobs.json");
  writeFileSync(
    join(dir, "entry.tsx"),
    `import {Rect} from '@framert/core'
 export default {width:64,height:64,frames:4,fps:[10,1],variables:{color:"#ff0000"},render({variables}){return <Rect width={64} height={64} fill={variables.color}/>}}`,
  );
  writeFileSync(
    manifest,
    JSON.stringify(
      [
        { out: "red.webm", quality: "draft" },
        { out: "bad.mp4", vars: { color: 1 } },
        { out: "blue.gif", vars: { color: "#0000ff" } },
      ].map((v) => ({ ...v, entry: "entry.tsx" })),
    ),
  );
  const r = spawnSync(process.execPath, ["cli.mjs", "batch", manifest]);
  assert.equal(r.status, 1);
  assert.deepEqual(
    JSON.parse(r.stdout).results.map((x) => x.ok),
    [true, false, true],
  );
  for (const [file, codec, channel] of [
    ["red.webm", "vp9", 0],
    ["blue.gif", "gif", 2],
  ]) {
    const path = join(dir, file);
    const [v] = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-count_frames",
        "-show_streams",
        "-of",
        "json",
        path,
      ]),
    ).streams;
    assert.equal(v.codec_name, codec);
    assert.equal(v.nb_read_frames, "4");
    const rgb = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-i",
      path,
      "-frames:v",
      "1",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ]);
    assert.ok(rgb[channel] > 200);
  }
});

test("offline docs include the CLI reference", () => {
  assert.match(run("docs").markdown, /npm run bench/);
});
