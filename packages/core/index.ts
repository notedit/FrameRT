export type Shape = {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  radius: number;
  opacity: number;
};
export type Scene = Shape | Scene[];
type RectProps = Pick<Shape, "width" | "height" | "fill"> & Partial<Shape>;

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

export function Group({ children }: { children?: Scene }): Scene {
  return children ?? [];
}

export function defineVideo(video: {
  width: number;
  height: number;
  fps: [number, number];
  frames: number;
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
