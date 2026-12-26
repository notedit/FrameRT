import type { PathScenePayload } from "./threert";

export type Shape = {
  path_scene?: PathScenePayload;
  mesh?: { width: number; height: number; vertices: number[][] };
  clip?: [number, number, number, number];
  texture?:
    | {
        kind: "path";
        d: string;
        width: number;
        height: number;
        stroke: number;
        filled: boolean;
      }
    | { kind: "image"; src: string }
    | {
        kind: "video";
        src: string;
        frame: number;
        width: number;
        height: number;
      }
    | {
        kind: "text";
        font: string;
        text: string;
        size: number;
        width: number;
        height: number;
        align?: "left" | "center" | "right";
        line_height?: number;
        wrap?: boolean;
      };
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  radius: number;
  opacity: number;
};
export type Scene = Shape | Scene[];
type RectProps = Pick<Shape, "width" | "height" | "fill"> &
  Partial<Omit<Shape, "texture" | "clip">>;

export function Rect({
  x = 0,
  y = 0,
  width,
  height,
  fill,
  radius = 0,
  opacity = 1,
}: RectProps): Shape {
  return { x, y, width, height, fill, radius, opacity };
}

export function Group({
  children,
  x = 0,
  y = 0,
  scale = 1,
}: {
  children?: Scene;
  x?: number;
  y?: number;
  scale?: number;
}): Scene {
  if (![x, y, scale].every(Number.isFinite) || scale < 0)
    throw Error("Invalid transform");
  if (!children || scale === 0) return [];
  if (!x && !y && scale === 1) return children;
  function transform(node: Scene): Scene {
    return Array.isArray(node)
      ? node.map(transform)
      : {
          ...node,
          ...(node.clip
            ? {
                clip: [
                  x + node.clip[0] * scale,
                  y + node.clip[1] * scale,
                  x + node.clip[2] * scale,
                  y + node.clip[3] * scale,
                ] as Shape["clip"],
              }
            : {}),
          x: x + node.x * scale,
          y: y + node.y * scale,
          width: node.width * scale,
          height: node.height * scale,
          radius: node.radius * scale,
        };
  }
  return transform(children);
}
export function keyframes(
  frame: number,
  points: readonly (readonly [number, number])[],
) {
  if (
    !Number.isFinite(frame) ||
    !points.length ||
    points.some(
      ([f, v], i) =>
        !Number.isFinite(f) ||
        !Number.isFinite(v) ||
        (i > 0 && points[i - 1][0] >= f),
    )
  )
    throw Error("Expected increasing keyframes");
  const end = points.findIndex(([f]) => frame <= f);
  if (end < 0) return points[points.length - 1][1];
  if (end === 0) return points[0][1];
  const [f, a] = points[end - 1],
    [g, b] = points[end];
  return tween(frame, [f, g], [a, b]);
}

export function defineVideo<
  V extends Record<string, string | number | boolean> = Record<string, never>,
>(video: {
  variables?: V;
  width: number;
  height: number;
  fps: [number, number];
  frames: number;
  images?: Record<string, string>;
  videos?: Record<string, string>;
  fonts?: Record<string, string>;
  audio?: {
    src: string;
    start?: number;
    offset?: number;
    duration?: number;
    fadeIn?: number;
    fadeOut?: number;
    gain?: number;
  }[];
  render(context: {
    frame: number;
    time: number;
    variables: Readonly<V>;
  }): Scene;
}) {
  return video;
}

export function tween(
  frame: number,
  [start, end]: [number, number],
  [a, b]: [number, number],
  easing: "linear" | "easeOutCubic" = "linear",
) {
  if (end <= start) throw Error("Invalid tween interval");
  const t = Math.min(1, Math.max(0, (frame - start) / (end - start)));
  return a + (b - a) * (easing === "linear" ? t : 1 - (1 - t) ** 3);
}

export function Image({
  src,
  ...props
}: Omit<RectProps, "fill" | "texture"> & { src: string }): Shape {
  return {
    ...Rect({ ...props, fill: "#ffffff" }),
    texture: { kind: "image", src },
  };
}

export function Text({
  children,
  font = "sans-serif",
  size,
  width,
  height,
  align = "left",
  lineHeight,
  wrap,
  x = 0,
  y = size,
  fill = "#ffffff",
  opacity = 1,
}: {
  children: string | number | readonly (string | number)[];
  font?: string;
  size: number;
  width?: number;
  height?: number;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  wrap?: boolean;
  x?: number;
  y?: number;
  fill?: string;
  opacity?: number;
}): Shape {
  const text = Array.isArray(children)
    ? children.map(String).join("")
    : String(children);
  const lines = text.split("\n");
  const maxLineChars = Math.max(
    ...lines.map((line) => Array.from(line).length),
    1,
  );
  const explicitWidth = width !== undefined;
  const resolvedWidth = Math.max(
    1,
    Math.ceil(explicitWidth ? width : maxLineChars * size),
  );
  const resolvedWrap = wrap ?? explicitWidth;
  const resolvedLineHeight = Math.max(
    1,
    Math.round(lineHeight ?? size * 1.25),
  );
  let estimatedLines = lines.length;
  if (resolvedWrap && explicitWidth) {
    estimatedLines = lines.reduce((sum, line) => {
      const len = Math.max(1, Array.from(line).length);
      return sum + Math.max(1, Math.ceil((len * size) / resolvedWidth));
    }, 0);
  }
  const resolvedHeight = Math.max(
    1,
    Math.ceil(
      height ?? estimatedLines * resolvedLineHeight + Math.ceil(size * 0.35),
    ),
  );
  return {
    ...Rect({
      x,
      y: y - size,
      width: resolvedWidth,
      height: resolvedHeight,
      fill,
      opacity,
    }),
    texture: {
      kind: "text",
      text,
      font,
      size,
      width: resolvedWidth,
      height: resolvedHeight,
      align,
      line_height: resolvedLineHeight,
      wrap: resolvedWrap,
    },
  };
}
export function Path({
  d,
  width,
  height,
  strokeWidth = 0,
  filled = true,
  ...props
}: RectProps & { d: string; strokeWidth?: number; filled?: boolean }): Shape {
  return {
    ...Rect({ ...props, width, height }),
    texture: { kind: "path", width, height, d, stroke: strokeWidth, filled },
  };
}

export function Clip({
  x = 0,
  y = 0,
  width,
  height,
  children,
}: {
  x?: number;
  y?: number;
  width: number;
  height: number;
  children: Scene;
}): Scene {
  function intersect(node: Scene): Scene {
    if (Array.isArray(node)) return node.map(intersect);
    const [l, t, r, b] = node.clip ?? [x, y, x + width, y + height];
    return {
      ...node,
      clip: [
        Math.max(l, x),
        Math.max(t, y),
        Math.min(r, x + width),
        Math.min(b, y + height),
      ],
    };
  }
  return intersect(children);
}

export function Sequence({
  frame,
  start = 0,
  duration,
  children,
}: {
  frame: number;
  start?: number;
  duration: number;
  children: (localFrame: number) => Scene;
}): Scene {
  if (![frame, start, duration].every(Number.isSafeInteger) || duration < 1)
    throw Error("Invalid sequence");
  return frame >= start && frame - start < duration
    ? children(frame - start)
    : [];
}

export function Transition({
  from,
  to,
  width,
  height,
  progress,
  mode = "wipe",
}: {
  from: Scene;
  to: Scene;
  width: number;
  height: number;
  progress: number;
  mode?: "wipe" | "slide";
}): Scene {
  if (!Number.isFinite(progress)) throw Error("Invalid progress");
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  const edge = Math.round(width * progress);
  return mode === "wipe"
    ? [from, Clip({ width: edge, height, children: to })]
    : Clip({
        width,
        height,
        children: [
          Group({ x: -edge, children: from }),
          Group({ x: width - edge, children: to }),
        ],
      });
}

export type Cue = { startMs: number; endMs: number; text: string };
function timestamp(s: string) {
  const m = /^(?:(\d+):)?([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(s);
  if (!m) throw Error("Invalid caption timestamp " + s);
  return (
    ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 +
    Number(m[4])
  );
}
export function parseCaptions(input: string): Cue[] {
  const blocks = input
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n[ \t]*\n+/);
  return blocks.flatMap((block) => {
    if (!block || /^(WEBVTT|NOTE|REGION|STYLE)(?:\s|$)/.test(block)) return [];
    const lines = block.split("\n");
    if (!lines[0].includes("-->")) lines.shift();
    const match = /^(\S+)\s+-->\s+(\S+)/.exec(lines.shift() ?? "");
    if (!match || !lines.length) throw Error("Invalid subtitle cue");
    const startMs = timestamp(match[1]),
      endMs = timestamp(match[2]);
    if (startMs >= endMs) throw Error("Invalid cue range");
    return [{ startMs, endMs, text: lines.join("\n") }];
  });
}
export function captionsAt(
  cues: Cue[],
  frame: number,
  fps: readonly [number, number],
) {
  const t = 1000 * frame * fps[1];
  return cues
    .filter((c) => c.startMs * fps[0] <= t && t < c.endMs * fps[0])
    .map((c) => c.text)
    .join("\n");
}

export function Video({
  src,
  frame,
  offset = 0,
  width,
  height,
  ...props
}: Omit<RectProps, "fill"> & {
  src: string;
  frame: number;
  offset?: number;
}): Shape {
  if (
    ![frame, offset].every((v) => Number.isSafeInteger(v) && v >= 0) ||
    frame + offset > 1e7
  )
    throw Error("Invalid video frame");
  return {
    ...Rect({ ...props, width, height, fill: "#ffffff" }),
    texture: {
      kind: "video",
      src,
      frame: frame + offset,
      width: Math.ceil(width),
      height: Math.ceil(height),
    },
  };
}
