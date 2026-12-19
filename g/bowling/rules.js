export const ROUND_SECONDS = 60;
export const BALL_LIMIT = 10;
export const AIM_PERIOD = 2.7;
export const POWER_TRAVEL = 1;
export const SWEET_SPOT = 0.81;
export const SWEET_WIDTH = 0.055;
export const LANE_EDGE = 1.35;
export const PIN_GAP = 0.42;

export const pins = Array.from({ length: 4 }, (_, row) =>
  Array.from({ length: row + 1 }, (_, col) => ({
    row, col, x: (col - row / 2) * PIN_GAP, back: row * 0.38,
  })),
).flat();

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const MAX_AIM = 1.19;

export function aimAt(seconds) {
  return MAX_AIM * Math.sin(2 * Math.PI * Math.max(0, seconds) / AIM_PERIOD);
}

export function powerAt(seconds) {
  return 1 - Math.abs(1 - (Math.max(0, seconds) / POWER_TRAVEL) % 2);
}

export function ballX(aim, hook, progress) {
  return aim * progress + hook * progress ** 3;
}

export function judgeRoll(aim, power) {
  const hook = (power - SWEET_SPOT) * 1.26;
  const hitX = ballX(aim, hook, 1);
  const gutter = Math.abs(hitX) >= LANE_EDGE;
  const force = 0.53 + 0.64 * power - 1.25 * Math.abs(power - SWEET_SPOT);
  const energy = [];
  const pinIds = [];

  // A pin can be hit by the ball or by either of its two neighbors in the row ahead.
  for (const [id, { row, col, x, back }] of pins.entries()) {
    const direct = force - row * 0.16 - Math.abs(x - ballX(aim, hook, 1 + back * 0.05)) * 1.22;
    const prev = row * (row - 1) / 2;
    const left = col > 0 ? energy[prev + col - 1] : 0;
    const right = col < row ? energy[prev + col] : 0;
    const contact = Math.max(direct, Math.max(left, right) - 0.19);
    energy.push(!gutter && contact >= 0.37 ? contact : 0);
    if (energy[id]) pinIds.push(id);
  }
  return { aim, power, hook, gutter, hitX, pinIds, flight: 1.32 - 0.62 * power };
}

export function newRound(now) {
  return {
    phase: "aim", aimAt: now, deadline: now + ROUND_SECONDS, aim: 0, chargeAt: null,
    shot: null, results: [], score: 0, strikes: 0, endedBy: null,
  };
}

export function atTime(round, now) {
  const { phase, shot, deadline, results } = round;
  if (phase === "title" || phase === "done") return round;
  let next = round;
  if (phase === "roll" && shot.impactAt <= Math.min(now, deadline)) {
    const count = shot.pinIds.length;
    next = {
      ...round, phase: "impact", results: [...results, count],
      score: round.score + count, strikes: round.strikes + Number(count === pins.length),
    };
  }
  if (next.phase === "impact" && shot.resetAt <= Math.min(now, deadline)) {
    if (next.results.length === BALL_LIMIT) {
      return { ...next, phase: "done", endedBy: "balls" };
    }
    next = { ...next, phase: "aim", aimAt: shot.resetAt, aim: 0, shot: null };
  }
  if (now >= deadline) {
    return {
      ...next, phase: "done",
      shot: next.phase === "impact" ? shot : null,
      endedBy: next.results.length === BALL_LIMIT ? "balls" : "time",
    };
  }
  return next;
}

export function press(round, now) {
  const next = atTime(round, now);
  if (next.phase === "aim") {
    return { ...next, phase: "ready", aim: aimAt(now - next.aimAt) };
  }
  return next.phase === "ready" ? { ...next, phase: "power", chargeAt: now } : next;
}

export function release(round, now) {
  const next = atTime(round, now);
  if (next.phase !== "power") return next;
  const shot = judgeRoll(next.aim, powerAt(now - next.chargeAt));
  const impactAt = now + shot.flight;
  return {
    ...next, phase: "roll", chargeAt: null,
    shot: { ...shot, beganAt: now, impactAt, resetAt: impactAt + 0.95 },
  };
}

export function cancel(round) {
  return round.phase === "power" ? { ...round, phase: "ready", chargeAt: null } : round;
}

export function rollProgress(shot, now) {
  return clamp01((now - shot.beganAt) / shot.flight);
}
