#!/usr/bin/env node
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const CLI = fileURLToPath(new URL("../cli.mjs", import.meta.url));

const TOOLS = [
  {
    name: "framert_doctor",
    description:
      "Check local FrameRT environment: FFmpeg, ffprobe, libx264, and native wgpu GPU adapter.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "framert_compositions",
    description: "List candidate .tsx video compositions in a directory.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string", description: "Directory to scan (default: examples)" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "framert_inspect",
    description:
      "Inspect a FrameRT .tsx project: resolution, fps, frame count, duration, variables, asset hashes, and ThreeRT path-tracing status.",
    inputSchema: {
      type: "object",
      required: ["entry"],
      properties: {
        entry: { type: "string", description: "Path to .tsx entry file" },
        vars: { type: "object", description: "Optional variable overrides" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "framert_lint",
    description:
      "Validate every frame of a .tsx composition for invalid geometry, undeclared assets, PathScene3D errors, off-canvas layers, and overlapping text boxes.",
    inputSchema: {
      type: "object",
      required: ["entry"],
      properties: {
        entry: { type: "string", description: "Path to .tsx entry file" },
        vars: { type: "object", description: "Optional variable overrides" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "framert_sheet",
    description:
      "Render a multi-frame Contact Sheet PNG in one GPU session and return both the grid manifest JSON and the inline PNG image for multimodal visual inspection.",
    inputSchema: {
      type: "object",
      required: ["entry"],
      properties: {
        entry: { type: "string", description: "Path to .tsx entry file" },
        frames: {
          type: "array",
          items: { type: "integer", minimum: 0 },
          description: "Explicit frame indices to include (overrides count)",
        },
        count: {
          type: "integer",
          minimum: 1,
          maximum: 64,
          description: "Number of evenly spaced frames to sample (default: 6)",
        },
        cols: {
          type: "integer",
          minimum: 1,
          maximum: 16,
          description: "Grid column count (default: auto)",
        },
        tileWidth: {
          type: "integer",
          minimum: 32,
          maximum: 2048,
          description: "Width of each tile in pixels (default: 480)",
        },
        vars: { type: "object", description: "Optional variable overrides" },
        out: {
          type: "string",
          description: "Optional .png output path to persist on disk",
        },
        overwrite: {
          type: "boolean",
          description: "Allow replacing an existing file at out (default: false)",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "framert_frame",
    description:
      "Render a single frame as PNG and return both metadata and the inline PNG image for high-resolution visual verification (e.g. reference path tracing).",
    inputSchema: {
      type: "object",
      required: ["entry", "at"],
      properties: {
        entry: { type: "string", description: "Path to .tsx entry file" },
        at: { type: "integer", minimum: 0, description: "0-based frame index" },
        vars: { type: "object", description: "Optional variable overrides" },
        out: {
          type: "string",
          description: "Optional .png output path to persist on disk",
        },
        overwrite: {
          type: "boolean",
          description: "Allow replacing an existing file at out (default: false)",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "framert_render",
    description:
      "Render a full video (.mp4, .webm, or .gif) with BT.709 color management and return completion metadata plus ffprobe verification.",
    inputSchema: {
      type: "object",
      required: ["entry", "out"],
      properties: {
        entry: { type: "string", description: "Path to .tsx entry file" },
        out: { type: "string", description: "Output path (.mp4, .webm, or .gif)" },
        vars: { type: "object", description: "Optional variable overrides" },
        quality: {
          type: "string",
          enum: ["draft", "standard", "high"],
          description: "Encoding quality preset (default: standard)",
        },
        encoder: {
          type: "string",
          enum: ["libx264", "h264_videotoolbox", "h264_nvenc"],
          description: "MP4 video encoder (default: libx264)",
        },
        overwrite: {
          type: "boolean",
          description: "Allow replacing an existing file at out (default: false)",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "framert_docs",
    description: "Return FrameRT's local README API & CLI documentation.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

async function runCli(args) {
  try {
    const { stdout } = await execFileAsync(process.execPath, [CLI, ...args], {
      maxBuffer: 32 << 20,
    });
    return { ok: true, data: JSON.parse(stdout) };
  } catch (err) {
    if (err.stdout) {
      try {
        return { ok: false, data: JSON.parse(err.stdout) };
      } catch {}
    }
    throw new Error(err.stderr?.trim() || err.message);
  }
}

async function probeMedia(file) {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-count_frames",
    "-show_streams",
    "-of",
    "json",
    file,
  ]);
  return JSON.parse(stdout).streams.map((s) => ({
    codecType: s.codec_type,
    codec: s.codec_name,
    width: s.width,
    height: s.height,
    frames: s.nb_read_frames ? Number(s.nb_read_frames) : undefined,
    frameRate: s.r_frame_rate,
    duration: s.duration ? Number(s.duration) : undefined,
    colorSpace: s.color_space,
    colorRange: s.color_range,
    sampleRate: s.sample_rate ? Number(s.sample_rate) : undefined,
  }));
}

async function withPngTarget(outArg, overwrite, fn) {
  if (outArg) {
    const target = resolve(outArg);
    if (overwrite) await unlink(target).catch(() => {});
    const res = await fn(target);
    const png = await readFile(target);
    return { res, png };
  }
  const dir = await mkdtemp(join(tmpdir(), "framert-mcp-"));
  const target = join(dir, "out.png");
  try {
    const res = await fn(target);
    const png = await readFile(target);
    return { res, png };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function handleToolCall(name, args = {}) {
  const varsArgs = args.vars ? ["--vars", JSON.stringify(args.vars)] : [];

  if (name === "framert_doctor") {
    const r = await runCli(["doctor"]);
    return {
      isError: !r.ok,
      content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }],
    };
  }
  if (name === "framert_compositions") {
    const r = await runCli(["compositions", args.dir ?? "examples"]);
    return {
      isError: !r.ok,
      content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }],
    };
  }
  if (name === "framert_docs") {
    const r = await runCli(["docs"]);
    return {
      isError: !r.ok,
      content: [{ type: "text", text: r.data.markdown ?? JSON.stringify(r.data) }],
    };
  }
  if (name === "framert_inspect") {
    const r = await runCli(["inspect", args.entry, ...varsArgs]);
    return {
      isError: !r.ok,
      content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }],
    };
  }
  if (name === "framert_lint") {
    const r = await runCli(["lint", args.entry, ...varsArgs]);
    return {
      isError: !r.ok,
      content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }],
    };
  }
  if (name === "framert_sheet") {
    const { res, png } = await withPngTarget(
      args.out,
      Boolean(args.overwrite),
      async (target) => {
        const cliArgs = [
          "sheet",
          args.entry,
          "--out",
          target,
          ...varsArgs,
          ...(Array.isArray(args.frames)
            ? ["--frames", args.frames.join(",")]
            : []),
          ...(args.count !== undefined ? ["--count", String(args.count)] : []),
          ...(args.cols !== undefined ? ["--cols", String(args.cols)] : []),
          ...(args.tileWidth !== undefined
            ? ["--tile-width", String(args.tileWidth)]
            : []),
        ];
        const r = await runCli(cliArgs);
        if (!r.ok) throw new Error(r.data.message ?? "sheet failed");
        return r.data;
      },
    );
    return {
      content: [
        { type: "text", text: JSON.stringify(res, null, 2) },
        { type: "image", data: png.toString("base64"), mimeType: "image/png" },
      ],
    };
  }
  if (name === "framert_frame") {
    const { res, png } = await withPngTarget(
      args.out,
      Boolean(args.overwrite),
      async (target) => {
        const r = await runCli([
          "frame",
          args.entry,
          "--at",
          String(args.at),
          "--out",
          target,
          ...varsArgs,
        ]);
        if (!r.ok) throw new Error(r.data.message ?? "frame failed");
        return r.data;
      },
    );
    return {
      content: [
        { type: "text", text: JSON.stringify(res, null, 2) },
        { type: "image", data: png.toString("base64"), mimeType: "image/png" },
      ],
    };
  }
  if (name === "framert_render") {
    const target = resolve(args.out);
    if (args.overwrite) await unlink(target).catch(() => {});
    const r = await runCli([
      "render",
      args.entry,
      "--out",
      target,
      ...varsArgs,
      ...(args.quality ? ["--quality", args.quality] : []),
      ...(args.encoder ? ["--encoder", args.encoder] : []),
    ]);
    if (!r.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }],
      };
    }
    const streams = await probeMedia(target);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ ...r.data, streams }, null, 2),
        },
      ],
    };
  }
  throw new Error("Unknown tool: " + name);
}

export async function handleRequest(msg) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32600, message: "Invalid Request" },
    };
  }
  const hasId = Object.hasOwn(msg, "id") && msg.id !== undefined;
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code, message) => ({
    jsonrpc: "2.0",
    id: msg.id,
    error: { code, message },
  });

  if (msg.method === "notifications/initialized" || msg.method.startsWith("notifications/")) {
    return null;
  }
  if (msg.method === "initialize") {
    return reply({
      protocolVersion: msg.params?.protocolVersion ?? "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "framert", version: "0.2.0" },
      instructions:
        "FrameRT renders TypeScript/JSX + vanilla Three.js scenes natively with ThreeRT hardware path tracing and cosmic-text typography. Typical agent loop: framert_inspect -> framert_lint -> framert_sheet (visual check) -> edit TSX -> framert_frame (high-SPP check) -> framert_render.",
    });
  }
  if (msg.method === "ping") return reply({});
  if (msg.method === "tools/list") return reply({ tools: TOOLS });
  if (msg.method === "tools/call") {
    const { name, arguments: toolArgs } = msg.params ?? {};
    if (typeof name !== "string") return fail(-32602, "Missing tool name");
    try {
      return reply(await handleToolCall(name, toolArgs));
    } catch (err) {
      return reply({
        isError: true,
        content: [{ type: "text", text: err.message }],
      });
    }
  }
  return hasId ? fail(-32601, "Method not found: " + msg.method) : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const response = await handleRequest(msg);
      if (response) process.stdout.write(JSON.stringify(response) + "\n");
    } catch (err) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: " + err.message },
        }) + "\n",
      );
    }
  });
}
