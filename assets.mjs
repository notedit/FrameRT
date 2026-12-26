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
