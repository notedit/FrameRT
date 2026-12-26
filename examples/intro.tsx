import { defineVideo, Rect, tween } from "@framert/core";

const series = (count: number) => Array.from({ length: count }, (_, i) => i);
const colors = [
  "#ffe3a0",
  "#ffd482",
  "#ffc271",
  "#ffae62",
  "#ff995b",
  "#ff8053",
  "#ff694f",
  "#ff544e",
  "#f83e55",
  "#eb315d",
  "#db2666",
  "#c8216e",
  "#ae2179",
];

export default defineVideo({
  width: 1280,
  height: 720,
  frames: 90,
  fps: [30, 1],
  render({ frame, time }) {
    const y = tween(frame, [0, 89], [354, 267], "easeOutCubic");
    return (
      <>
        <Rect width={1280} height={720} fill="#100e29" />
        {series(84).map((i) => (
          <Rect
            x={(i * 367 + time * 6) % 1280}
            y={(i * i * 53) % 415}
            width={2 + (i % 2)}
            height={2 + (i % 2)}
            opacity={0.45 + 0.35 * Math.sin(i + time * 3)}
            fill="#ffead5"
          />
        ))}
        {colors.map((fill, i) => {
          const half = Math.sqrt(169 ** 2 - ((i - 6) * 26) ** 2);
          return (
            <Rect
              x={640 - half}
              y={y + (i - 6) * 26 - 11}
              width={half * 2}
              height={25 - i * 0.85}
              radius={6}
              fill={fill}
            />
          );
        })}
        {["#462662", "#2d1d51", "#191338"].map((fill, k) =>
          series(320).map((i) => {
            const x = i * 4;
            const u = x + time * (12 + 10 * k);
            const top = Math.round(
              425 +
                32 * k -
                0.23 * Math.abs(x - 640) +
                38 * Math.sin(u / 80 + 3 * k) +
                8 * Math.sin(u / 18 + k) +
                3 * Math.cos(u / 6),
            );
            return (
              <Rect
                x={x}
                y={top}
                width={4}
                height={Math.max(0, 458 - top)}
                fill={fill}
              />
            );
          }),
        )}
        <Rect y={458} width={1280} height={262} fill="#100e29" />
        {series(40).map((i) => {
          const p = ((i + time * 4) % 40) / 40;
          const w = (1 - p) * 300 * (0.75 + 0.25 * Math.cos(i * 7));
          return (
            <Rect
              x={640 - w / 2 + Math.sin(i * 15 + time * 3) * 50 * p}
              y={458 + p * p * 260}
              width={w}
              radius={4}
              height={2 + p * 5}
              opacity={1 - p}
              fill="#ff6753"
            />
          );
        })}
        <Rect x={80} y={654} width={1120} height={2} fill="#403853" />
        <Rect
          x={tween(frame, [0, 89], [80, 1144])}
          y={652}
          width={56}
          height={6}
          radius={3}
          fill="#ffe3a0"
        />
      </>
    );
  },
});
