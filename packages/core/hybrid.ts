import { parseDocument } from "htmlparser2";
import {
  Mesh,
  Matrix3,
  Matrix4,
  Vector3,
  type Scene as World,
  type PerspectiveCamera,
} from "@threert/scene";
import { Rect, Text, type Shape, type Scene } from "./index";
export {
  PathScene3D,
  PMREMGenerator,
  ThreeRTSkyAtmosphere,
  ThreeRTVolume,
  attachMaterialFunction,
  resetPathScenes,
  type PathScene3DProps,
} from "./threert";

type Viewport = {
  scene: World;
  camera: PerspectiveCamera;
  width: number;
  height: number;
  x?: number;
  y?: number;
  opacity?: number;
};
export function Scene3D({
  scene,
  camera,
  width,
  height,
  x = 0,
  y = 0,
  opacity = 1,
}: Viewport): Shape {
  const { near, far, fov, aspect } = camera;
  if (!(near > 0 && far > near && aspect > 0 && fov > 0 && fov < 180))
    throw Error("Invalid perspective camera");
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const view = camera.matrixWorld.clone().invert();
  const focal = 1 / Math.tan((fov * Math.PI) / 360);
  const vertices: number[][] = [];
  scene.traverseVisible((obj) => {
    if (!(obj instanceof Mesh)) return;
    const geometry = obj.geometry,
      indices = geometry.getIndex();
    const positions = geometry.getAttribute("position"),
      normals = geometry.getAttribute("normal");
    if (!positions || !normals) throw Error("Mesh needs positions and normals");
    const transform = new Matrix4().multiplyMatrices(view, obj.matrixWorld);
    const normalMatrix = new Matrix3().getNormalMatrix(transform);
    const { r, g, b } = obj.material.color;
    const count = indices?.count ?? positions.count;
    if (count % 3 || vertices.length + count > 300000)
      throw Error("Invalid triangle count");
    const p = new Vector3(),
      n = new Vector3();
    for (let i = 0; i < count; i++) {
      const k = indices ? indices.getX(i) : i;
      p.fromBufferAttribute(positions, k).applyMatrix4(transform);
      n.fromBufferAttribute(normals, k).applyNormalMatrix(normalMatrix);
      // Preserve w for perspective-correct interpolation. WebGPU depth is [0,1].
      vertices.push([
        (p.x * focal) / aspect,
        p.y * focal,
        ((-p.z - near) * far) / (far - near),
        -p.z,
        n.x,
        n.y,
        n.z,
        r,
        g,
        b,
      ]);
    }
  });
  return {
    ...Rect({ x, y, width, height, opacity, fill: "#ffffff" }),
    mesh: { width, height, vertices },
  };
}

const supported = new Set([
  "position",
  "left",
  "top",
  "width",
  "height",
  "background",
  "border-radius",
  "color",
  "font-size",
  "opacity",
]);
function styleOf(css: string) {
  const style: Record<string, string> = Object.create(null);
  for (const item of css.split(";")) {
    if (!item.trim()) continue;
    const [name, value, ...rest] = item.split(":").map((v) => v.trim());
    if (!supported.has(name) || !value || rest.length)
      throw Error("Unsupported style: " + item);
    style[name] = value;
  }
  if (style.position && style.position !== "absolute")
    throw Error("Expected absolute positioning");
  return style;
}
function px(input: string | undefined, fallback = 0) {
  if (input === undefined) return fallback;
  if (!/^-?\d+(?:\.\d+)?px$|^0$/.test(input))
    throw Error("Expected px: " + input);
  return parseFloat(input);
}

// Explicitly bounded HTML subset. No DOM, scripting, remote styles or resource loads.
export function Html({
  markup,
  font,
  x = 0,
  y = 0,
}: {
  markup: string;
  font: string;
  x?: number;
  y?: number;
}): Scene {
  const document = parseDocument(markup);
  const output: Shape[] = [];
  function visit(
    nodes: typeof document.children,
    left: number,
    top: number,
    size: number,
    color: string,
    alpha: number,
    depth: number,
  ) {
    if (depth > 32) throw Error("HTML nesting limit");
    for (const el of nodes) {
      if (el.type === "comment" || (el.type === "text" && !el.data.trim()))
        continue;
      if (
        el.type !== "tag" ||
        !["div", "span", "section", "h1", "p"].includes(el.name)
      )
        throw Error("Unsupported HTML element");
      if (Object.keys(el.attribs).some((k) => k !== "style"))
        throw Error("Only inline style is supported");
      const s = styleOf(el.attribs.style ?? "");
      const x = left + px(s.left),
        y = top + px(s.top),
        width = px(s.width),
        height = px(s.height);
      const fill = s.color ?? color,
        em = px(s["font-size"], size),
        opacity = alpha * Number(s.opacity ?? 1);
      if (!(opacity >= 0 && opacity <= 1) || !Number.isInteger(em) || em <= 0)
        throw Error("Invalid HTML typography or opacity");
      if (s.background) {
        if (width <= 0 || height <= 0)
          throw Error("HTML background needs width and height");
        output.push(
          Rect({
            x,
            y,
            width,
            height,
            radius: px(s["border-radius"]),
            fill: s.background,
            opacity,
          }),
        );
      }
      const content = el.children
        .filter((node) => node.type === "text")
        .map((node) => node.data)
        .join("")
        .trim();
      if (content)
        output.push(
          Text({
            x,
            y: y + em,
            size: em,
            width: width || undefined,
            font,
            fill,
            opacity,
            children: content,
          }),
        );
      visit(
        el.children.filter((node) => node.type !== "text"),
        x,
        y,
        em,
        fill,
        opacity,
        depth + 1,
      );
    }
  }
  visit(document.children, x, y, 16, "#ffffff", 1, 0);
  return output;
}
