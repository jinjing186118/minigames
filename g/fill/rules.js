// Rules of the pour, in millimetres and seconds. Everything is a closed formula of
// how long the player held, so the outcome is the same at any frame rate.
export const BRIM = 120; // height of the glass
export const MENISCUS = 1.5; // how far above the brim surface tension still holds
export const FULL_FLOW = 30; // mm of water level per second at full pour
export const RAMP_UP = 60; // how fast the flow builds while holding
export const TAPER = 120; // how fast the flow dies after letting go
export const DUCK_ODDS = 1 / 30;

const SECONDS_TO_FULL = FULL_FLOW / RAMP_UP;

// Water level and flow after holding for `seconds`.
export function whileHolding(seconds) {
  if (seconds <= SECONDS_TO_FULL) {
    return { level: (RAMP_UP * seconds * seconds) / 2, flow: RAMP_UP * seconds };
  }
  const levelAtFull = (RAMP_UP * SECONDS_TO_FULL * SECONDS_TO_FULL) / 2;
  return { level: levelAtFull + FULL_FLOW * (seconds - SECONDS_TO_FULL), flow: FULL_FLOW };
}

// The pour keeps trickling for a moment after the player lets go.
export function afterLettingGo(level, flow, seconds) {
  const trickle = flow / TAPER;
  const t = Math.min(seconds, trickle);
  return {
    level: level + flow * t - (TAPER * t * t) / 2,
    flow: flow - TAPER * t,
    still: seconds >= trickle,
  };
}

export function overflows(level) {
  return level > BRIM + MENISCUS;
}

// "short": below the brim. "dome": above it but held. "flood": over the edge.
export function judge(level) {
  if (overflows(level)) return "flood";
  return level > BRIM ? "dome" : "short";
}

export function gapToBrim(level) {
  return Math.round(Math.abs(BRIM - level) * 100) / 100;
}

// ISO calendar dates are UTC. A stride coprime to 45 visits each whole-mm
// mark from 60 through 104 once per cycle, with at least 17 mm between days.
const dayNumber = (date) => Date.parse(date) / 86400000;

export function dailyTarget(date) {
  return 60 + ((dayNumber(date) * 17) % 45 + 45) % 45;
}

export function dailyScore(level, target) {
  if (overflows(level)) return { outcome: "flood", gap: null };
  const gap = Math.round(Math.abs(level - target) * 100) / 100;
  return { outcome: gap === 0 ? "exact" : level < target ? "below" : "above", gap };
}

// A completed spill counts as a visit but has no score.
export function dailyRecord(previous, date, gap) {
  if (previous?.date === date) {
    const improved = gap !== null && (previous.best === null || gap < previous.best);
    return improved ? { ...previous, best: gap } : previous;
  }
  const consecutive = previous && dayNumber(date) - dayNumber(previous.date) === 1;
  return { date, best: gap, streak: consecutive ? previous.streak + 1 : 1 };
}
