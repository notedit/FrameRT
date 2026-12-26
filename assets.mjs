import { realpath, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve, relative, isAbsolute, sep } from "node:path";

export async function resolveAssets(file, video) {
  const root = dirname(await realpath(file));
  const manifest = [];
  const paths = {
    images: Object.create(null),
    fonts: Object.create(null),
    audio: Object.create(null),
  };
  for (const kind of Object.keys(paths)) {
    const entries = video[kind] ?? (kind === "audio" ? [] : {});
    if (
      typeof entries !== "object" ||
      Array.isArray(entries) !== (kind === "audio")
    )
      throw Error("Invalid " + kind);
    for (const [id, value] of Object.entries(entries)) {
      const src = kind === "audio" ? value?.src : value;
      const fail = (code) => {
        throw Object.assign(Error(code + " " + src), { code, asset: src });
      };
      if (typeof src !== "string" || !src || isAbsolute(src))
        fail("ASSET_INVALID");
      const path = await realpath(resolve(root, src)).catch(() =>
        fail("ASSET_MISSING"),
      );
      const rel = relative(root, path);
      if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel))
        fail("ASSET_OUTSIDE_ROOT");
      if (!(await stat(path)).isFile()) fail("ASSET_INVALID");
      const hash = createHash("sha256");
      for await (const data of createReadStream(path)) hash.update(data);
      manifest.push({ kind, id, src, sha256: hash.digest("hex") });
      paths[kind][id] = path;
    }
  }
  return { manifest, paths };
}

export function audioArgs(video) {
  const {
    audio = [],
    fps: [n, d],
    frames,
    assets,
  } = video;
  if (!audio.length) return [];
  const [{ start = 0, gain = 1, src }] = audio;
  if (
    audio.length !== 1 ||
    !src.toLowerCase().endsWith(".wav") ||
    !Number.isSafeInteger(start) ||
    start < 0 ||
    start >= frames ||
    !Number.isFinite(gain) ||
    gain < 0
  )
    throw Error(
      "Expected one WAV with a valid start frame and non-negative gain",
    );
  const samples = (f) => Number((BigInt(f) * 48000n * BigInt(d)) / BigInt(n));
  const filter = [
    "aresample=48000",
    "volume=" + gain,
    "adelay=" + samples(start) + "S:all=1",
    "apad",
    "atrim=end_sample=" + samples(frames),
  ];
  return [
    "-i",
    assets.paths.audio[0],
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-af",
    filter.join(","),
    "-c:a",
    "aac",
  ];
}
