import test from "node:test";
import assert from "node:assert/strict";
import { Group, Rect, keyframes } from "../packages/core/index.ts";
test("nested transforms are local and leave inputs intact", () => {
  const shape = Rect({ width: 4, height: 3, radius: 1, fill: "#ffeedd" });
  const out = Group({
    x: 4,
    y: 1,
    scale: 2,
    children: Group({ x: 5, y: 6, scale: 3, children: [shape] }),
  });
  assert.deepEqual(out, [
    { ...shape, x: 14, y: 13, width: 24, height: 18, radius: 6 },
  ]);
  assert.equal(shape.radius, 1);
});
test("keyframes clamp and interpolate across uneven intervals", () => {
  const points = [
    [0, 2],
    [10, 6],
    [14, 0],
  ];
  assert.deepEqual(
    [-1, 5, 10, 12, 15].map((f) => keyframes(f, points)),
    [2, 4, 6, 3, 0],
  );
  assert.throws(() =>
    keyframes(1, [
      [1, 0],
      [1, 1],
    ]),
  );
});

import {
  Sequence,
  Transition,
  parseCaptions,
  captionsAt,
} from "../packages/core/index.ts";
test("sequence local clock, transition boundaries and clipping", () => {
  const a = Rect({ width: 100, height: 20, fill: "#000000" }),
    b = { ...a, fill: "#ffffff" };
  const sample = (frame) =>
    Sequence({ frame, start: 5, duration: 3, children: (x) => ({ ...a, x }) });
  assert.deepEqual(sample(4), []);
  assert.equal(sample(7).x, 2);
  assert.deepEqual(sample(8), []);
  const p = { from: a, to: b, width: 100, height: 20 };
  assert.equal(Transition({ ...p, progress: 1 }), b);
  assert.equal(Transition({ ...p, progress: 0.25 })[1].clip[2], 25);
  assert.equal(Transition({ ...p, progress: 0.25, mode: "slide" })[1].x, 75);
});
test("SRT and WebVTT overlap, fractional rates, exclusive end", () => {
  const cues = parseCaptions(
    "1\r\n00:00:00,000 --> 00:00:01,001\r\nA\r\n\r\n2\r\n00:00:00,500 --> 00:00:02,000\r\nB",
  );
  assert.equal(captionsAt(cues, 29, [30000, 1001]), "A\nB");
  assert.equal(captionsAt(cues, 30, [30000, 1001]), "B");
  assert.equal(
    parseCaptions(
      "WEBVTT\n\n00:01.000 --> 00:02.000 align:center\nline\ntwo",
    )[0].text,
    "line\ntwo",
  );
  assert.throws(() => parseCaptions("00:02.000 --> 00:01.000\nbad"));
});
