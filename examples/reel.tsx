import {
  defineVideo,
  Sequence,
  Transition,
  Video,
  Rect,
  Text,
  Group,
  parseCaptions,
  captionsAt,
  tween,
} from "@framert/core";
const fps: [number, number] = [24, 1];
const cues = parseCaptions(`WEBVTT

00:00.000 --> 00:01.000
用代码写视频

00:01.000 --> 00:02.500
精准控制每一帧

00:02.500 --> 00:04.000
原生视频引擎`);
export default defineVideo({
  width: 960,
  height: 540,
  frames: 96,
  fps,
  variables: { accent: "#ff714c", title: "FrameRT" },
  fonts: { bold: "assets/demo.otf" },
  videos: { sun: "assets/scene.mp4" },
  audio: [
    { src: "assets/sync.wav", start: 24, duration: 4, gain: 0.6 },
    { src: "assets/sync.wav", start: 60, duration: 5, gain: 0.4 },
  ],
  render({ frame, variables: { accent, title } }) {
    const backdrop = <Rect width={960} height={540} fill="#100e29" />;
    const intro = (
      <>
        {backdrop}
        <Group x={62} y={tween(frame, [0, 22], [24, 0], "easeOutCubic")}>
          <Rect width={64} height={9} fill={accent} y={132} />
          <Text font="bold" y={270} size={115} fill="#fff5ec">
            {title}
          </Text>
          <Text font="bold" y={335} size={29} fill={accent}>
            TYPE IN MOTION / 01
          </Text>
        </Group>
      </>
    );
    return (
      <>
        {backdrop}
        <Sequence frame={frame} duration={24}>
          {() => intro}
        </Sequence>
        <Sequence frame={frame} start={24} duration={72}>
          {(local) => (
            <Transition
              mode="slide"
              from={intro}
              width={960}
              height={540}
              progress={tween(local, [0, 14], [0, 1], "easeOutCubic")}
              to={<Video src="sun" frame={local} width={960} height={540} />}
            />
          )}
        </Sequence>
        <Rect width={960} height={89} y={451} fill="#100e29" />
        <Rect x={65} y={485} width={9} height={23} fill={accent} />
        <Text x={90} y={507} font="bold" size={26}>
          {captionsAt(cues, frame, fps)}
        </Text>
        <Text x={758} y={506} font="bold" size={22} fill={accent}>
          24 FPS
        </Text>
        <Rect width={(frame + 1) * 10} height={5} y={535} fill={accent} />
      </>
    );
  },
});
