import { realpath, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve, relative, isAbsolute, sep } from "node:path";

export async function resolveAssets(file, video) {
  const root = dirname(await realpath(file));
  const manifest = [];
  const paths = {
    images: Object.create(null),
    videos: Object.create(null),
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

export function audioArgs(video, codec = "aac", standalone = false) {
  const {
    audio = [],
    fps: [n, d],
    frames,
    assets,
  } = video;
  if (!audio.length) return [];
  const samples = (f) => Number((BigInt(f) * 48000n * BigInt(d)) / BigInt(n));
  const inputs = [],
    filters = [];
  for (const [
    i,
    {
      start = 0,
      offset = 0,
      duration = frames - start,
      fadeIn = 0,
      fadeOut = 0,
      gain = 1,
    },
  ] of audio.entries()) {
    if (
      ![start, offset, duration, fadeIn, fadeOut].every(
        (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e7,
      ) ||
      duration === 0 ||
      start + duration > frames ||
      fadeIn + fadeOut > duration ||
      !Number.isFinite(gain) ||
      gain < 0
    )
      throw Error("Invalid audio track " + i);
    const count = samples(start + duration) - samples(start);
    const chain = [
      "aresample=48000",
      "atrim=start_sample=" +
        samples(offset) +
        ":end_sample=" +
        (samples(offset) + count),
      "asetpts=PTS-STARTPTS",
      "volume=" + gain,
    ];
    if (fadeIn) chain.push("afade=t=in:ns=" + samples(fadeIn));
    if (fadeOut)
      chain.push(
        "afade=t=out:ss=" +
          (count - samples(fadeOut)) +
          ":ns=" +
          samples(fadeOut),
      );
    chain.push(
      "adelay=" + samples(start) + "S:all=1",
      "apad",
      "atrim=end_sample=" + samples(frames),
    );
    filters.push(
      "[" +
        (i + (standalone ? 0 : 1)) +
        ":a:0]" +
        chain.join(",") +
        "[a" +
        i +
        "]",
    );
    inputs.push("-i", assets.paths.audio[i]);
  }
  filters.push(
    audio.map((_, i) => "[a" + i + "]").join("") +
      "amix=inputs=" +
      audio.length +
      ":normalize=0[mix]",
  );
  return [
    ...inputs,
    "-filter_complex",
    filters.join(";"),
    ...(standalone ? [] : ["-map", "0:v:0"]),
    "-map",
    "[mix]",
    "-c:a",
    codec,
  ];
}
