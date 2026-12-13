// Game time in seconds. It follows real time, so a slow device plays at the same
// speed as a fast one. It stands still while the tab is hidden and can be driven by
// hand in tests.
const LONGEST_FRAME = 0.5;

export function createClock() {
  let time = 0;
  let frameStamp = null;
  let manual = false;

  document.addEventListener("visibilitychange", () => {
    frameStamp = null;
  });

  return {
    get time() {
      return time;
    },
    pause() {
      frameStamp = null;
    },
    // Called once per animation frame; returns the seconds that just passed.
    frame(stamp) {
      const elapsed =
        manual || frameStamp === null ? 0 : Math.min(LONGEST_FRAME, Math.max(0, (stamp - frameStamp) / 1000));
      frameStamp = stamp;
      time += elapsed;
      return elapsed;
    },
    // Game time of an input event, which usually lands between two frames.
    timeOf(event) {
      const stamp = event?.timeStamp;
      if (manual || frameStamp === null || !(stamp > 0)) return time;
      return time + Math.min(LONGEST_FRAME, Math.max(0, (stamp - frameStamp) / 1000));
    },
    takeOver() {
      manual = true;
    },
    advance(seconds) {
      manual = true;
      time += seconds;
    },
  };
}

export function everyFrame(clock, draw, host, onPause = () => {}) {
  let visible = true;
  let paused = false;
  if (host && "IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    }).observe(host);
  }
  const tick = (stamp) => {
    if (visible && !document.hidden) {
      if (paused) clock.pause();
      paused = false;
      draw(clock.frame(stamp));
    } else {
      if (!paused) onPause();
      paused = true;
      clock.pause();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
