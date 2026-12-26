import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject, packets } from "../project.mjs";

test("ThreeRT depth, HTML overlay, transparent clear and resized viewport", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hybrid-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "check.tsx");
  writeFileSync(
    file,
    `
 import {Html,Scene3D} from "@framert/core/hybrid"
 import {Scene,PerspectiveCamera,Mesh,MeshStandardMaterial,BoxGeometry} from "@threert/scene"
 export default {width:96,height:96,fps:[30,1],frames:5,render({frame}){
 const scene=new Scene(),camera=new PerspectiveCamera(40,1,0.1,20)
 camera.position.z=5
 const near=new Mesh(new BoxGeometry(),new MeshStandardMaterial({color:0xff0000}))
 const far=new Mesh(new BoxGeometry(),new MeshStandardMaterial({color:0x0000ff}))
 near.position.z=1.2
 if(frame===3) near.visible=false
 scene.add(...(frame===1?[far,near]:[near,far]))
 const side=frame===2?48:96
 if(frame===4)return <Html font="ui" markup="<script>ignored</script>"/>
 return <>
 <Html font="ui" markup='<section style="width:96px;height:96px;background:#00ff00"></section>'/>
 <Scene3D scene={scene} camera={camera} width={side} height={side}/>
 <Html font="ui" markup='<div style="left:40px;top:40px"><div style="left:8px;width:8px;height:16px;background:#0000ff;opacity:0.5"></div></div>'/>
 </>
 }}`,
  );
  const project = await loadProject(file);
  const order = [0, 1, 3, 2, 0];
  const header = packets(project, 0, 0).next().value;
  const input =
    header + order.map((i) => Array.from(packets(project, i, 1))[1]).join("");
  const data = execFileSync("target/debug/framert-render", { input });
  const stride = 96 * 96 * 4;
  const image = (i) => data.subarray(i * stride, (i + 1) * stride);
  const pixel = (frame, x, y) => [
    ...image(frame).subarray((y * 96 + x) * 4, (y * 96 + x) * 4 + 4),
  ];
  assert.equal(data.length, stride * 5);
  assert.deepEqual(image(0), image(1));
  assert.deepEqual(image(0), image(4));
  assert.deepEqual(pixel(0, 0, 0), [0, 255, 0, 255]);
  const [r, g, b] = pixel(0, 46, 48);
  assert.ok(r > 160 && g < 50 && b < 50);
  const mixed = pixel(0, 50, 48);
  assert.ok(mixed[0] < r && mixed[0] > 100 && Math.abs(mixed[2] - 188) < 3);
  assert.ok(pixel(2, 46, 48)[2] > 160);
  assert.ok(pixel(3, 24, 24)[0] > 160);
  assert.deepEqual(pixel(3, 46, 48), [0, 255, 0, 255]);
  assert.throws(() => project.render({ frame: 4 }), /Unsupported HTML/);
});
