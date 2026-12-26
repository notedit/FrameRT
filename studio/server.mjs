import { createServer } from "node:http";
import { execFile, spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readFile, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { loadProject, headerPacket, framePacket } from "../project.mjs";
import { audioArgs } from "../assets.mjs";

const page = await readFile(new URL("index.html", import.meta.url));
function resolveBinary() {
  const exe = process.platform === "win32" ? ".exe" : "";
  const binOf = (profile) =>
    fileURLToPath(
      new URL("../target/" + profile + "/framert-render" + exe, import.meta.url),
    );
  if (process.env.FRAMERT_PROFILE) return binOf(process.env.FRAMERT_PROFILE);
  const rel = binOf("release");
  const dbg = binOf("debug");
  if (existsSync(rel) && (!existsSync(dbg) || statSync(rel).mtimeMs >= statSync(dbg).mtimeMs))
    return rel;
  return dbg;
}
const binary = resolveBinary();
function session(video) {
  const child = spawn(binary, [], { stdio: ["pipe", "pipe", "inherit"] });
  const chunks = child.stdout[Symbol.asyncIterator]();
  child.stdin.on("error", () => child.kill());
  child.on("error", () => child.stdout.destroy());
  const bytes = video.width * video.height * 4;
  let tail = Promise.resolve();
  child.stdin.write(headerPacket(video));
  async function draw(frame) {
    const line = framePacket(video, frame);
    child.stdin.write(line);
    const rgba = Buffer.allocUnsafe(bytes);
    for (let pos = 0; pos < bytes; ) {
      const { done, value } = await chunks.next();
      if (done) throw Error("Renderer stopped");
      pos += value.copy(rgba, pos);
    }
    return rgba;
  }
  return {
    close: () => child.kill(),
    frame(index) {
      const result = tail.then(() => draw(index));
      tail = result.catch(() => {});
      return result;
    },
  };
}

async function stamp(files) {
  return JSON.stringify(
    await Promise.all(
      files.map(async (f) => (await stat(f).catch(() => null))?.mtimeMs),
    ),
  );
}

export async function studio(file, port = 0) {
  let state,
    version = 0,
    error = "",
    refreshing = false;
  async function reload() {
    const v = await loadProject(file);
    const files = [
      ...v.inputs,
      ...Object.values(v.assets.paths).flatMap(Object.values),
    ];
    const previous = await stamp(files);
    const args = audioArgs(v, "pcm_s16le", true);
    const renderer = session(v);
    try {
      await renderer.frame(0);
    } catch (e) {
      renderer.close();
      throw e;
    }
    state?.renderer.close();
    state = { renderer, files, previous, version: ++version, video: v, args };
    error = "";
  }
  await reload();
  const timer = setInterval(async () => {
    if (refreshing) return;
    refreshing = true;
    try {
      const now = await stamp(state.files);
      if (now !== state.previous) {
        state.previous = now;
        await reload();
      }
    } catch (e) {
      error = e.message;
    } finally {
      refreshing = false;
    }
  }, 450);
  const server = createServer(async (req, res) => {
    const current = state;
    const { video: v, renderer, args, version } = current;
    const send = (type, data, status = 200) =>
      res
        .writeHead(status, {
          "content-type": type,
          "cache-control": "no-store",
          "cross-origin-resource-policy": "same-origin",
          "x-frame-options": "DENY",
        })
        .end(data);
    try {
      if (
        req.method !== "GET" ||
        req.headers.host !== "127.0.0.1:" + server.address().port ||
        req.headers["sec-fetch-site"] === "cross-site"
      )
        return send("text/plain", "Forbidden", 403);
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/") return send("text/html; charset=utf-8", page);
      if (url.pathname === "/meta")
        return send(
          "application/json",
          JSON.stringify({
            width: v.width,
            height: v.height,
            fps: v.fps,
            frames: v.frames,
            audio: !!args.length,
            version,
            error,
          }),
        );
      if (url.searchParams.get("v") !== String(version))
        return send("text/plain", "Reload", 409);
      if (url.pathname === "/audio" && args.length) {
        current.audio ??= promisify(execFile)(
          "ffmpeg",
          ["-v", "error", ...args, "-f", "wav", "pipe:1"],
          { encoding: "buffer", maxBuffer: 128 << 20 },
        );
        return send("audio/wav", (await current.audio).stdout);
      }
      const index = Number(url.searchParams.get("i"));
      if (
        url.pathname === "/rgba" &&
        Number.isSafeInteger(index) &&
        index >= 0 &&
        index < v.frames
      )
        return send("application/octet-stream", await renderer.frame(index));
      send("text/plain", "Unknown frame", 404);
    } catch (e) {
      send("text/plain", e.message, 500);
    }
  });
  server.once("close", () => {
    clearInterval(timer);
    state.renderer.close();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  }).catch((e) => {
    clearInterval(timer);
    state.renderer.close();
    throw e;
  });
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await studio(
    process.argv[2] ?? "examples/product.tsx",
    Number(process.env.PORT ?? 4173),
  );
  console.log("http://127.0.0.1:" + server.address().port);
}
