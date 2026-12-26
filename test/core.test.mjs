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
