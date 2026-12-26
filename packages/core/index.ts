export type Shape = {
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
        kind: "text";
        font: string;
        text: string;
        size: number;
        width: number;
        height: number;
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

export function defineVideo(video: {
  width: number;
  height: number;
  fps: [number, number];
  frames: number;
  images?: Record<string, string>;
  fonts?: Record<string, string>;
  audio?: { src: string; start?: number; gain?: number }[];
  render(context: { frame: number; time: number }): Scene;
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
  font,
  size,
  width = Math.ceil(
    Math.max(
      ...children.split("\n").map((line) => Array.from(line).length),
      1,
    ) * size,
  ),
  x = 0,
  y = size,
  fill = "#ffffff",
  opacity = 1,
}: {
  children: string;
  font: string;
  size: number;
  width?: number;
  x?: number;
  y?: number;
  fill?: string;
  opacity?: number;
}): Shape {
  const height = Math.ceil(children.split("\n").length * size * 1.25) + 2;
  return {
    ...Rect({ x, y: y - size, width, height, fill, opacity }),
    texture: { kind: "text", text: children, font, size, width, height },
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
