import {
  defineVideo,
  Clip,
  Group,
  Image,
  Path,
  Rect,
  Text,
  keyframes,
  tween,
} from "@framert/core";
const ink = "#13152c",
  paper = "#f5f2eb",
  red = "#ff573e";
const indexes = Array.from({ length: 30 }, (_, i) => i);
function Label({
  x,
  y,
  size,
  children,
  fill = ink,
}: {
  x: number;
  y: number;
  size: number;
  children: string;
  fill?: string;
}) {
  return (
    <Text x={x} y={y} font="demo" size={size} fill={fill}>
      {children}
    </Text>
  );
}
export default defineVideo({
  width: 1920,
  height: 1080,
  fps: [30, 1],
  frames: 450,
  fonts: { demo: "assets/demo.otf" },
  images: { hero: "assets/sunset.png" },
  audio: [{ src: "assets/sync.wav", start: 120 }],
  render({ frame }) {
    const s = frame < 120 ? 0 : frame < 330 ? 1 : 2;
    const f = frame - [0, 120, 330][s];
    const enter = tween(f, [0, 36], [0, 1], "easeOutCubic");
    const dark = s === 1;
    const fg = dark ? paper : ink;
    const progress = keyframes(f, [
      [0, 0],
      [75, 0.45],
      [190, 1],
    ]);
    return (
      <>
        <Rect width={1920} height={1080} fill={dark ? ink : paper} />
        <Rect x={110} y={89} width={34} height={34} radius={17} fill={red} />
        <Label x={164} y={120} size={38} fill={fg}>
          FrameRT
        </Label>
        <Label x={1500} y={117} size={27} fill={fg}>
          {["01   /   COMPOSE", "02   /   TIMELINE", "03   /   RENDER"][s]}
        </Label>
        {s === 0 ? (
          <Group y={50 * (1 - enter)}>
            <Image
              x={930 + 60 * (1 - enter)}
              y={258}
              width={880}
              height={495}
              src="hero"
              radius={36}
            />
            <Label x={104} y={480} size={146}>
              FrameRT
            </Label>
            <Label x={110} y={600} size={65}>
              原生视频引擎
            </Label>
            <Label x={114} y={699} size={36} fill={red}>
              Write TypeScript. Render Native.
            </Label>
          </Group>
        ) : s === 1 ? (
          <>
            <Label x={110} y={330} size={92} fill={paper}>
              精准控制每一帧
            </Label>
            <Label x={112} y={410} size={38} fill={red}>
              FRAME BY FRAME
            </Label>
            {indexes.map((i) => (
              <Rect
                x={110 + i * 57}
                y={480}
                width={2}
                height={350}
                fill="#38394e"
              />
            ))}
            <Clip
              x={110}
              y={460}
              width={Math.max(2, progress * 1700)}
              height={400}
            >
              <Path
                x={110}
                y={460}
                width={1700}
                height={380}
                fill={red}
                filled={false}
                strokeWidth={14}
                d="M0 345 C450 345 330 35 730 140 S1060 350 1350 110 Q1460 15 1700 20"
              />
            </Clip>
            <Rect
              x={110 + progress * 1700}
              y={470}
              width={5}
              height={372}
              fill={paper}
            />
          </>
        ) : (
          <Group y={60 * (1 - enter)}>
            <Path
              x={812}
              y={215}
              width={300}
              height={260}
              fill={red}
              d="M20 0 H280 L245 60 H20 Z M20 90 H210 L175 150 H20 Z M20 180 H105 L70 240 H20 Z"
            />
            <Label x={630} y={664} size={108}>
              用代码写视频
            </Label>
            <Label x={650} y={766} size={46}>
              github.com/notedit/FrameRT
            </Label>
          </Group>
        )}
        <Rect
          x={110}
          y={960}
          width={1700}
          height={5}
          fill={dark ? "#38394e" : "#dbd7cf"}
        />
        <Rect
          x={110}
          y={960}
          width={(1700 * (frame + 1)) / 450}
          height={5}
          fill={red}
        />
      </>
    );
  },
});
