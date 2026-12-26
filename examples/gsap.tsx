import { gsap } from "gsap";
import { defineVideo, Rect } from "@framert/core";

// Only use plain objects. The FrameRT clock drives all sampling.
const state = { x: 0 };
const timeline = gsap
  .timeline({ paused: true })
  .to(state, { x: 500, duration: 1, ease: "none" })
  .to(state, { x: 0, duration: 1, ease: "none" });
gsap.ticker.sleep();
export default defineVideo({
  width: 640,
  height: 360,
  fps: [30, 1],
  frames: 61,
  render({ time }) {
    timeline.totalTime(time, true);
    gsap.ticker.sleep();
    return (
      <Rect
        x={state.x}
        y={110}
        width={140}
        height={140}
        radius={70}
        fill="#ff6540"
      />
    );
  },
});
