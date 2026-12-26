import { spawnSync } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { audioArgs } from "./assets.mjs";

export async function init(dir) {
  await mkdir(dir, { recursive: true });
  const file = join(dir, "intro.tsx");
  await writeFile(
    file,
    `import { defineVideo, Rect, tween } from "@framert/core"

export default defineVideo({
  width: 640, height: 360, fps: [30,1], frames: 60,
  render({frame}) {
    return <>
      <Rect width={640} height={360} fill="#191432" />
      <Rect x={tween(frame,[0,59],[40,480],"easeOutCubic")} y={120}
        width={120} height={120} radius={60} fill="#ff6640" />
    </>
  }
})
`,
    { flag: "wx" },
  );
  return { file };
}

export async function compositions(dir) {
  const files = await readdir(dir, { withFileTypes: true });
  return {
    entries: files
      .filter((f) => f.isFile() && f.name.endsWith(".tsx"))
      .map((f) => join(dir, f.name))
      .sort(),
  };
}

export function info() {
  return {
    version: "0.2.0-dev",
    platform: process.platform,
    arch: process.arch,
    node: process.version,
  };
}
export function doctor(binary) {
  const tools = {};
  for (const cmd of ["ffmpeg", "ffprobe"]) {
    const check = spawnSync(cmd, ["-version"], { encoding: "utf8" });
    tools[cmd] = check.status === 0 ? check.stdout.split("\n")[0] : null;
  }
  const encoders = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], {
    encoding: "utf8",
  });
  const probe = spawnSync(binary, [], {
    input: '{"version":1,"width":2,"height":2}\n[]\n',
    timeout: 15000,
  });
  const adapter = probe.stderr?.toString().match(/wgpu: (.+)/)?.[1] ?? null;
  const libx264 = /\blibx264\b/.test(encoders.stdout ?? "");
  const ok = Boolean(
    tools.ffmpeg &&
      tools.ffprobe &&
      libx264 &&
      probe.status === 0 &&
      probe.stdout.length === 16,
  );
  return { ...info(), ...tools, adapter, libx264, ok };
}
export function lint(video) {
  audioArgs(video);
  const { frames, width, height, fps, assets } = video;
  const diagnostics = [];
  let errors = 0,
    warnings = 0;
  function add(level, code, frame, index, message) {
    if (level === "error") errors++;
    else warnings++;
    if (diagnostics.length < 100)
      diagnostics.push({ level, code, frame, index, message });
  }
  if (width % 2 || height % 2)
    add("error", "ODD_OUTPUT", 0, -1, "Use even dimensions for 4:2:0 encoding");
  for (let frame = 0; frame < frames; frame++) {
    try {
      const list = [
        video.render({ frame, time: (frame * fps[1]) / fps[0] }),
      ].flat(Infinity);
      if (list.length > 100000) throw Error("Node limit exceeded");
      for (const [index, node] of list.entries()) {
        const {
          x,
          y,
          width: w,
          height: h,
          fill,
          opacity,
          radius,
          texture: t,
        } = node;
        if (
          ![x, y, w, h, opacity, radius].every(Number.isFinite) ||
          w < 0 ||
          h < 0 ||
          radius < 0 ||
          opacity < 0 ||
          opacity > 1 ||
          !/^#[a-f0-9]{6}$/i.test(fill)
        )
          add(
            "error",
            "INVALID_SHAPE",
            frame,
            index,
            "Check numeric properties and color",
          );
        if (t && ["image", "text", "video"].includes(t.kind)) {
          const kind = t.kind === "text" ? "fonts" : t.kind + "s",
            id = t.kind === "text" ? t.font : t.src;
          if (!Object.hasOwn(assets.paths[kind], id))
            add("error", "UNDECLARED_ASSET", frame, index, id);
        }
        if (
          w * h * opacity > 0 &&
          (x + w <= 0 || y + h <= 0 || x >= width || y >= height)
        )
          add("warning", "OFF_CANVAS", frame, index, "Layer outside canvas");
      }
    } catch (e) {
      add("error", "FRAME_ERROR", frame, -1, e.message);
    }
  }
  return { ok: errors === 0, frames, errors, warnings, diagnostics };
}
