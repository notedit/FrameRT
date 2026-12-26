import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "framert-encoders-"));
const names = [
  "libx264",
  "h264_nvenc",
  "h264_qsv",
  "h264_vaapi",
  "h264_videotoolbox",
  "h264_amf",
];
const requested = process.argv[2];
if (requested && !names.includes(requested))
  throw Error("Choose " + names.join(", "));
function probe(name) {
  const movie = join(dir, name + ".mp4");
  const vaapi = name === "h264_vaapi";
  const start = performance.now();
  const result = spawnSync(
    "ffmpeg",
    [
      "-v",
      "error",
      ...(vaapi
        ? ["-vaapi_device", process.env.VAAPI_DEVICE ?? "/dev/dri/renderD128"]
        : []),
      "-f",
      "lavfi",
      "-i",
      "smptehdbars=size=1280x720:rate=30",
      "-frames:v",
      "90",
      "-vf",
      "setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709,format=nv12" +
        (vaapi ? ",hwupload" : ""),
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-color_range",
      "tv",
      "-c:v",
      name,
      ...(name === "h264_videotoolbox" ? ["-allow_sw", "0"] : []),
      "-b:v",
      "5M",
      movie,
    ],
    { encoding: "utf8", timeout: 30000 },
  );
  const elapsedMs = Math.round(performance.now() - start);
  if (result.status !== 0)
    return {
      name,
      ok: false,
      reason: result.error?.message ?? result.stderr.split("\n")[0],
    };
  const [v] = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-count_frames",
      "-show_streams",
      "-of",
      "json",
      movie,
    ]),
  ).streams;
  const ok =
    v.nb_read_frames === "90" &&
    v.color_space === "bt709" &&
    v.color_range === "tv" &&
    v.color_transfer === "bt709" &&
    v.color_primaries === "bt709";
  return {
    name,
    ok,
    frames: v.nb_read_frames,
    colorSpace: v.color_space,
    transfer: v.color_transfer,
    primaries: v.color_primaries,
    range: v.color_range,
    elapsedMs,
    fps: 90000 / elapsedMs,
  };
}
try {
  const report = (requested ? [requested] : names).map(probe);
  console.log(JSON.stringify(report, null, 2));
  if (!report.some((r) => r.ok)) process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
