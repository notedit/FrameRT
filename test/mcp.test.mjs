import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

test("MCP stdio server supports initialize, tools/list, sheet/frame inline PNGs, and render", { timeout: 60000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framert-mcp-test-"));
  const child = spawn(process.execPath, ["mcp/server.mjs"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  t.after(() => {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  const rl = createInterface({ input: child.stdout });
  const pending = new Map();
  rl.on("line", (line) => {
    const msg = JSON.parse(line);
    const resolve = pending.get(msg.id);
    if (resolve) {
      pending.delete(msg.id);
      resolve(msg);
    }
  });

  let nextId = 1;
  const call = (method, params) => {
    const id = nextId++;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      child.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
      );
    });
  };

  const init = await call("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "1.0" },
  });
  assert.equal(init.result.serverInfo.name, "framert");

  // Notifications must not emit responses.
  child.stdin.write(
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n",
  );

  const list = await call("tools/list", {});
  const names = list.result.tools.map((tool) => tool.name);
  for (const expected of [
    "framert_doctor",
    "framert_inspect",
    "framert_lint",
    "framert_sheet",
    "framert_frame",
    "framert_render",
  ]) {
    assert.ok(names.includes(expected), `missing tool ${expected}`);
  }

  const inspect = await call("tools/call", {
    name: "framert_inspect",
    arguments: { entry: "examples/intro.tsx" },
  });
  assert.equal(inspect.result.isError, false);
  assert.equal(JSON.parse(inspect.result.content[0].text).frames, 90);

  const sheet = await call("tools/call", {
    name: "framert_sheet",
    arguments: {
      entry: "examples/intro.tsx",
      frames: [0, 45, 89],
      cols: 3,
      tileWidth: 160,
    },
  });
  assert.equal(sheet.result.content.length, 2);
  assert.equal(sheet.result.content[1].type, "image");
  assert.equal(sheet.result.content[1].mimeType, "image/png");
  const sheetBuf = Buffer.from(sheet.result.content[1].data, "base64");
  assert.deepEqual([...sheetBuf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);

  const frame = await call("tools/call", {
    name: "framert_frame",
    arguments: { entry: "examples/intro.tsx", at: 45 },
  });
  assert.equal(frame.result.content[1].type, "image");
  const frameBuf = Buffer.from(frame.result.content[1].data, "base64");
  assert.deepEqual([...frameBuf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);

  const outMp4 = join(dir, "intro.mp4");
  const render = await call("tools/call", {
    name: "framert_render",
    arguments: {
      entry: "examples/intro.tsx",
      out: outMp4,
      quality: "draft",
    },
  });
  const renderData = JSON.parse(render.result.content[0].text);
  assert.equal(renderData.type, "complete");
  assert.equal(renderData.streams[0].frames, 90);
  assert.equal(renderData.streams[0].colorSpace, "bt709");
});
