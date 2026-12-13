import { LINES } from "./lines.js";

// All times are seconds. Only the caller reads the clock.
export const DURATION = 45;
export const BONUS = 0.85;
const INTERVAL = 0.38;

export function limitAt(time) {
  return Math.min(3, 1 + Math.floor(time / 15));
}

// Calculate boundaries on the same timeline as the press. Subtracting a
// nonzero start first can round an exact 85% press down to 84.999…%.
export function readLine(line, time, due = (at) => time >= at) {
  const { start, duration, text } = line;
  const p = Math.max(0, Math.min(1, (time - start) / duration));
  const reached = (fraction) => due(start + duration * fraction);
  function units(count) {
    const whole = Math.floor(p * count);
    if (whole < count && reached((whole + 1) / count)) return whole + 1;
    return whole > 0 && !reached(whole / count) ? whole - 1 : whole;
  }
  // First letter lands on the same beat in both languages. Spaces and
  // punctuation travel with the next letter and never consume a beat.
  const length = line.ends?.length ?? text.length;
  const late = reached(1);
  let shown = units(length);
  if (line.ends && !late) {
    const first = 1 / line.beats;
    const rest = Math.max(0, p - first) / (1 - first);
    shown = reached(first) ? Math.min(length - 1, 1 + Math.floor(rest * (length - 1))) : 0;
  }
  const bonus = !late && reached(BONUS);
  const points = late ? -15 : shown ? units(bonus ? 20 : 10) : 0;
  return { p, shown, left: length - shown, bonus, points, late };
}

export function fragmentOf(line, shown) {
  if (!shown) return "";
  return line.text.slice(0, line.ends ? line.ends[shown - 1] : shown);
}

// Version the date key together with the paired script and draw order.
function dailyRandom(day) {
  let state = 2166136261;
  for (const c of "interrupt-v1/" + day) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let z = Math.imul(state ^ (state >>> 15), state | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 2 ** 32;
  };
}

function schedule(random) {
  const ids = LINES.map((_, i) => i);
  const draw = (list) => list.splice(Math.floor(random() * list.length), 1)[0];
  // At most ceil(45 / 0.38) starts, including an immediate first line.
  return Array.from({ length: Math.ceil(DURATION / INTERVAL) }, () => {
    const rows = [0, 1, 2];
    return {
      lineId: draw(ids), duration: 1.6 + 1.6 * random(), cooldown: 0.3 + 0.6 * random(),
      order: [draw(rows), draw(rows), rows[0]],
    };
  });
}

export function newRound(now, { day = null, language = "zh", random = Math.random } = {}) {
  return {
    phase: "countdown", resumeAt: now + 3, offset: 0, time: 0,
    score: 0, hits: 0, missed: 0, combo: 0, closest: null, quotes: [],
    desks: Array.from({ length: 3 }, () => ({ line: null, ready: 0, last: null })),
    day, language, plan: schedule(day ? dailyRandom(day) : random), started: 0, next: 0,
  };
}

function speak(round) {
  const { lineId, duration, cooldown, order } = round.plan[round.started];
  const index = order.find((i) => !round.desks[i].line && round.desks[i].ready <= round.time);
  const desk = round.desks[index];
  const pair = LINES[lineId];
  const text = pair[round.language];
  const ends = round.language === "en" ? Array.from(text.matchAll(/[a-z]/gi), m => m.index + 1) : null;
  desk.last = null;
  desk.line = {
    id: ++round.started, lineId, text, ends, beats: pair.zh.length,
    start: round.time, duration, cooldown,
  };
  round.next = round.time + INTERVAL;
}

function settle(round, desk, due) {
  const { text, id, lineId, cooldown } = desk.line;
  const result = readLine(desk.line, round.time, due);
  const { points, shown, left, late, bonus } = result;
  const fragment = fragmentOf(desk.line, shown);
  desk.last = { ...result, at: round.time, id, text, fragment };
  desk.line = null;
  desk.ready = round.time + cooldown;
  round.next = Math.max(round.next, round.time + 0.12);
  round.score = Math.max(0, round.score + points);
  if (late) {
    round.missed++;
    round.combo = 0;
  } else {
    round.hits++;
    round.combo++;
    if (bonus) round.closest = Math.min(round.closest ?? Infinity, left);
    if (fragment) {
      round.quotes.push({ fragment, left, p: result.p, lineId });
      round.quotes.sort((a, b) => a.left - b.left || b.p - a.p);
      const first = round.quotes.findIndex(q => q.fragment === fragment);
      round.quotes = round.quotes.filter((q, i) => i === first || q.fragment !== fragment).slice(0, 3);
    }
  }
  return desk.last;
}

// Compare on the original clock, without rounding away a threshold when
// subtracting the countdown or the time spent in another tab.
function clockAt(round, at) {
  return round.resumeAt + (at - round.offset);
}

// Move from event to event, even when a single frame crosses several of them.
// The bell wins ties, then all expiries, then a new speaker, then input.
function runUntil(round, now) {
  while (round.phase === "playing") {
    let active = 0, expiry = Infinity, free = Infinity;
    for (const { line, ready } of round.desks) {
      if (line) {
        active++;
        expiry = Math.min(expiry, line.start + line.duration);
      } else free = Math.min(free, ready);
    }
    const open = active < limitAt(round.time) ? round.time : active * 15;
    const start = Math.max(open, free, round.next);
    const event = Math.min(expiry, start, DURATION);
    if (clockAt(round, event) > now) {
      round.time = Math.max(round.time, round.offset + (now - round.resumeAt));
      return;
    }
    round.time = event;
    if (event === DURATION) {
      round.phase = "done";
      return;
    }
    if (event === expiry) {
      for (const desk of round.desks) {
        if (desk.line && desk.line.start + desk.line.duration === event) settle(round, desk);
      }
    } else speak(round);
  }
}

export function update(round, now) {
  if (round.phase === "countdown" && now >= round.resumeAt) round.phase = "playing";
  if (round.phase !== "playing") return;
  runUntil(round, now);
}

export function pause(round, now) {
  update(round, now);
  if (round.phase === "playing" || round.phase === "countdown") round.phase = "hidden";
}

export function resume(round, now) {
  if (round.phase !== "hidden") return;
  round.offset = round.time;
  round.resumeAt = now + 3;
  round.phase = "countdown";
}

export function press(round, index, now) {
  const desk = round.desks[index];
  const visible = desk?.line;
  const allowed = round.phase === "playing" && now >= round.resumeAt;
  update(round, now);
  if (!allowed || round.phase !== "playing" || !visible || desk.line !== visible) return null;
  if (now < clockAt(round, visible.start)) return null;
  return settle(round, desk, (at) => now >= clockAt(round, at));
}
