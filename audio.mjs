import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

export function measureAudio(file) {
  const r = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-nostats",
      "-i",
      resolve(file),
      "-map",
      "0:a:0",
      "-af",
      "silencedetect=noise=-45dB:d=0.1,loudnorm=print_format=json",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8", maxBuffer: 16 << 20 },
  );
  if (r.status !== 0) throw r.error ?? Error("Audio analysis failed: " + file);
  const raw = JSON.parse(
    r.stderr.slice(r.stderr.lastIndexOf("{"), r.stderr.lastIndexOf("}") + 1),
  );
  const value = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const silence = [];
  for (const [, kind, time] of r.stderr.matchAll(
    /silence_(start|end): ([0-9.e+-]+)/g,
  )) {
    if (kind === "start") silence.push({ start: Number(time) });
    else if (silence.length) silence.at(-1).end = Number(time);
  }
  return {
    file,
    lufs: value(raw.input_i),
    truePeakDb: value(raw.input_tp),
    silence,
  };
}
export function matchGain(reference, target) {
  const a = measureAudio(reference),
    b = measureAudio(target);
  if (a.lufs === null || b.lufs === null || b.truePeakDb === null)
    throw Error("Need measurable audio on both inputs");
  const db = Math.min(a.lufs - b.lufs, 12, -1.5 - b.truePeakDb);
  return {
    reference: a,
    target: b,
    gain: 10 ** (db / 20),
    gainDb: db,
    remainingDb: a.lufs - b.lufs - db,
  };
}
