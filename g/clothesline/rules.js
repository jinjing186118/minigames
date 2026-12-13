// Positions 0 and 8 are fixed supports. All times are seconds since the round began.
export const COUNT = 7;
export const TIME = 45;
export const HEIGHT = 100;
export const PEAK = 0.2;
export const SETTLE = 0.4;
export const TYPES = {
  socks:  { name: "袜子",   weight: 1, length: 15, chance: 20 },
  shirt:  { name: "T恤",    weight: 2, length: 30, chance: 25 },
  towel:  { name: "毛巾",   weight: 2, length: 40, chance: 20 },
  jeans:  { name: "牛仔裤", weight: 4, length: 55, chance: 15 },
  sheet:  { name: "床单",   weight: 3, length: 70, chance: 10 },
  quilt:  { name: "湿棉被", weight: 6, length: 60, chance: 10 },
};

export function draw(random) {
  let end = 0;
  for (const [type, { chance }] of Object.entries(TYPES)) {
    end += chance;
    if (random < end / 100) return type;
  }
  throw new RangeError("Draw outside [0, 1)");
}

export function start(random) {
  return {
    phase: "playing", time: 0, reason: null, lockedAt: null, minimum: null,
    queue: Array.from({ length: COUNT }, () => draw(random())), hung: [],
  };
}

export function points(round) {
  return round.hung.reduce((sum, { type }) => sum + 10 * TYPES[type].weight, 0);
}

export function score(round) {
  return round.reason === "mud" ? 0 : points(round);
}

function load(at, t) {
  if (t >= at + SETTLE) return 1;
  if (t >= at + PEAK) return 1.25 - 0.25 * (t - (at + PEAK)) / (SETTLE - PEAK);
  return 1.25 * Math.max(0, t - at) / PEAK;
}

// Infinity gives the stable line, also used by the drag preview.
export function sag(hung, i, time = Infinity) {
  return hung.reduce((sum, { type, slot, at }) =>
    sum + TYPES[type].weight * Math.min(i, slot) * (8 - Math.max(i, slot)) / 4 * load(at, time), 0);
}

export function gaps(hung, time) {
  return hung.map(({ type, slot }) => HEIGHT - sag(hung, slot, time) - TYPES[type].length);
}

function lock(round, reason, lockedAt) {
  return { ...round, phase: "settling", reason, lockedAt, queue: [] };
}

// Between any two corners of the individual load curves EVERY hem is linear.
// Inspect all corners even on a skipped frame, then interpolate the earliest hit.
export function advance(round, to) {
  if (round.phase === "done" || to < round.time) return round;
  // Thousands of clock deltas can add up to just under 45. Snap only
  // sub-nanosecond drift at the deadline, for frames and inputs alike.
  if (to < TIME && TIME - to < 1e-9) to = TIME;
  if (round.phase === "playing" && to >= TIME) round = lock(round, "timeout", TIME);
  const { hung, lockedAt } = round;
  const end = lockedAt === null ? Infinity : Math.max(lockedAt, (hung.at(-1)?.at ?? -SETTLE) + SETTLE);
  const until = Math.min(to, end);
  const corners = hung.flatMap(({ at }) => [at + PEAK, at + SETTLE])
    .filter(t => round.time < t && t < until).sort((a, b) => a - b);
  let { time, minimum } = round;
  for (const t of [...corners, until]) {
    const next = gaps(hung, t);
    if (next.some(gap => gap <= 1e-10)) {
      const prev = gaps(hung, time);
      let hit = t;
      for (let i = 0; i < next.length; i++) {
        if (prev[i] <= 1e-10) hit = time;
        else if (next[i] <= 0) hit = Math.min(hit, time + (t - time) * prev[i] / (prev[i] - next[i]));
      }
      return { ...round, phase: "done", reason: "mud", time: hit,
        lockedAt: Math.min(lockedAt ?? hit, hit), minimum: 0, queue: [] };
    }
    if (next.length) minimum = Math.min(minimum ?? Infinity, ...next);
    time = t;
  }
  return { ...round, phase: time === end ? "done" : round.phase, time, minimum };
}

export function hang(round, slot, t) {
  const now = advance(round, t);
  if (now.phase !== "playing" || !Number.isInteger(slot) || slot < 1 || slot > COUNT ||
      now.hung.some(item => item.slot === slot)) return now;
  const [type, ...queue] = now.queue;
  const hung = [...now.hung, { type, slot, at: now.time }];
  const next = { ...now, queue, hung };
  // The new garment already has its full length at zero load.
  return advance(queue.length ? next : lock(next, "full", now.time), now.time);
}

export function finish(round, t) {
  const now = advance(round, t);
  return now.phase === "playing" ? advance(lock(now, "finish", now.time), now.time) : now;
}
