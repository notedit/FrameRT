import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { studio } from "../studio/server.mjs";

test(
  "preview seeks in arbitrary order, matches PNG pixels and survives invalid edits",
  { timeout: 20000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "fr-studio-")),
      file = join(dir, "index.tsx");
    const source = `import {Rect} from '@framert/core'
 export default {width:66,height:32,frames:60,fps:[30,1],render({frame}){return <Rect x={frame} width={6} height={10} fill="#ff0000"/>}}`;
    writeFileSync(file, source);
    const server = await studio(file);
    t.after(() => {
      server.close();
      server.closeAllConnections();
      rmSync(dir, { recursive: true, force: true });
    });
    const get = (path) =>
      fetch("http://127.0.0.1:" + server.address().port + path);
    async function pixels(i, v = 1) {
      const r = await get("/rgba?v=" + v + "&i=" + i);
      assert.ok(r.ok);
      return Buffer.from(await r.arrayBuffer());
    }
    const start = performance.now();
    for (const i of [45, 5, 14]) assert.equal((await pixels(i))[4 * i], 255);
    t.diagnostic(
      "3 seeks including HTTP in " +
        (performance.now() - start).toFixed(1) +
        " ms",
    );
    const png = join(dir, "out.png");
    execFileSync(process.execPath, [
      "cli.mjs",
      "frame",
      file,
      "--at",
      "14",
      "--out",
      png,
    ]);
    assert.deepEqual(
      await pixels(14),
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-i",
        png,
        "-pix_fmt",
        "rgba",
        "-f",
        "rawvideo",
        "-",
      ]),
    );
    async function waitFor(fn) {
      for (let i = 0; i < 50; i++) {
        const meta = await (await get("/meta")).json();
        if (fn(meta)) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.fail("preview reload timed out");
    }
    writeFileSync(file, "invalid TSX");
    await waitFor((m) => m.error);
    assert.equal((await pixels(10))[40], 255);
    writeFileSync(file, source.replace("#ff0000", "#00ff00"));
    await waitFor((m) => m.version === 2);
    assert.equal((await pixels(10, 2))[41], 255);
  },
);
