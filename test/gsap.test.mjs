import test from "node:test";
import assert from "node:assert/strict";
import { loadProject } from "../project.mjs";
test("paused GSAP seeks plain objects without a browser or a running clock", async () => {
  const video = await loadProject("examples/gsap.tsx");
  const sample = (frame) => video.render({ frame, time: frame / 30 }).x;
  assert.deepEqual(
    [60, 15, 30, 0, 45, 15].map(sample),
    [0, 250, 500, 0, 250, 250],
  );
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(sample(15), 250);
});
