import test from "node:test";
import assert from "node:assert/strict";
import { LINES } from "../g/interrupt/lines.js";
import { fragmentOf, DURATION, readLine, newRound, update, press, pause, resume, limitAt } from "../g/interrupt/rules.js";

function seeded(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function playing() {
  const r = newRound(-3, { random: () => 0 });
  update(r, 0);
  return r;
}

test("continuous progress, including thresholds with a nonzero start", () => {
  for (const start of [0, 21.76]) {
    const line = { text: "甲乙丙丁戊己", start, duration: 1.9 };
    const at = (p) => readLine(line, start + line.duration * p);
    for (const [p, points] of [[0, 0], [0.15, 0], [0.4, 4], [0.8499999, 8],
      [0.85, 17], [0.95, 19], [0.999999, 19], [1, -15]]) {
      assert.equal(at(p).points, points);
    }
    assert.equal(at(0.8499999).shown, at(0.85).shown);
    assert.equal(at(0.85).left, 1);
    assert.equal(at(0.95).bonus, true);
    assert.equal(at(1).late, true);
  }
});

test("single press, empty row, before the first character, ordinary hit and cooldown", () => {
  const r = playing();
  assert.equal(press(r, 1, 0), null);
  assert.equal(press(r, 0, 0).shown, 0);
  assert.equal(press(r, 0, 0), null);
  assert.equal(r.score, 0);
  assert.equal(r.quotes.length, 0);
  assert.equal(r.desks[0].ready, 0.3);
  update(r, 0.4);
  assert.equal(press(r, 1, 0.5), null);
  assert.equal(press(r, 0, 0.38 + 1.6 * 0.4).points, 4);
  assert.equal(r.closest, null);
  assert.equal(r.combo, 2);
  assert.equal(r.score, 4);
  assert.equal(r.quotes.length, 1);
});

test("a press at expiry or after a long frame cannot hit a replacement", () => {
  const r = playing();
  r.score = 5;
  r.combo = 4;
  assert.equal(press(r, 0, 1.6), null);
  assert.equal(r.missed, 1);
  assert.equal(r.score, 0);
  assert.equal(r.combo, 0);
  update(r, 1.75);
  assert.equal(press(r, 1, 5.1), null);
  assert.equal(r.hits, 0);
  assert.equal(r.missed, 3);
});

function deadlines(at) {
  const r = playing();
  r.score = 35;
  r.time = at - 1;
  for (const [i, desk] of r.desks.entries()) {
    desk.line = { id: i + 1, start: at - 2, text: LINES[i].zh, duration: i === 2 ? 2.5 : 2, cooldown: 0.4 };
  }
  return r;
}

test("both expiries precede scoring a third line at the same instant", () => {
  const r = deadlines(40);
  assert.equal(press(r, 2, 40).points, 8);
  assert.equal(r.missed, 2);
  assert.equal(r.combo, 1);
  assert.equal(r.score, 13);
});

test("bell wins ties, but a missed sentence immediately before it counts", () => {
  const r = deadlines(DURATION);
  assert.equal(press(r, 2, 45), null);
  assert.equal(r.phase, "done");
  update(r, 100);
  assert.equal(r.time, 45);
  assert.equal(r.score, 35);
  assert.equal(r.missed, 0);
  const before = deadlines(44.99999);
  update(before, 100);
  assert.equal(before.score, 5);
  assert.equal(before.missed, 2);
});

test("best three genuine fragments, minimum bonus remainder, no combo multiplier", () => {
  const r = playing();
  const cuts = [];
  let total = 0;
  for (const p of [0.84, 0.95, 0.85, 0.98, 0.91, 0.97]) {
    while (!r.desks.some((d) => d.line)) update(r, r.time + 0.02);
    const i = r.desks.findIndex((d) => d.line);
    const { start, duration, text } = r.desks[i].line;
    const hit = press(r, i, start + duration * p);
    cuts.push([text.slice(0, Math.floor(p * text.length)), text.length - Math.floor(p * text.length), p]);
    total += Math.floor(p * (p >= 0.85 ? 20 : 10));
    assert.equal(r.score, total);
    assert.equal(hit.bonus, p >= 0.85);
  }
  cuts.sort((a, b) => a[1] - b[1] || b[2] - a[2]);
  assert.deepEqual(r.quotes.map((q) => q.fragment), cuts.slice(0, 3).map(([s]) => s));
  assert.equal(r.closest, 1);
});

test("stage limits, staggering, cooldown, no repeats across seeds", () => {

  for (let seed = 1; seed <= 24; seed++) {
    const r = newRound(-3, { random: seeded(seed) });
    const seen = [], ready = [0, 0, 0], maxima = [0, 0, 0];
    for (let tick = 0; tick < 4500; tick++) {
      const t = tick / 100;
      update(r, t);
      const active = r.desks.map((d) => d.line).filter(Boolean);
      const phase = Math.floor(t / 15);
      maxima[phase] = Math.max(maxima[phase], active.length);
      assert.ok(active.length <= limitAt(t));
      assert.equal(new Set(active.map((s) => s.text)).size, active.length);
      for (const [i, { line, last }] of r.desks.entries()) {
        if (last) ready[i] = r.desks[i].ready;
        if (!line) continue;
        if (line.id > seen.length) {
          assert.ok(line.duration >= 1.6 && line.duration <= 3.2);
          assert.ok(line.cooldown >= 0.3 && line.cooldown <= 0.9);
          assert.ok(line.start >= ready[i]);
          if (seen.length) {
            assert.notEqual(line.text, seen.at(-1).text);
            assert.ok(line.start > seen.at(-1).start + 0.37);
          }
          assert.equal(LINES[line.lineId].zh, line.text);
          seen.push(line);
          assert.equal(new Set(seen.map((s) => s.text)).size, seen.length);
        }
        if (tick % 30 === 0 && seed % 2 && t % 15 < 10) press(r, i, t);
      }
    }
    assert.deepEqual(maxima, [1, 2, 3]);
    assert.equal(seen.length, r.started);
  }
});

test("single jump and small frames resolve the same events", () => {
  const run = (step) => {
    const r = newRound(0, { random: seeded(8) });
    for (let t = 0; t < 48; t += step) update(r, t);
    update(r, 48);
    return JSON.stringify(r);
  };
  assert.equal(run(100), run(1 / 120));
});

test("hide freezes everything, resume counts three seconds, restart clears state", () => {
  const r = playing();
  press(r, 0, 1.5);
  pause(r, 2);
  const state = JSON.stringify(r);
  update(r, 20);
  assert.equal(press(r, 1, 50), null);
  assert.equal(JSON.stringify(r), state);
  resume(r, 80);
  assert.equal(press(r, 1, 82.99), null);
  update(r, 83);
  assert.equal(r.time, 2);
  assert.equal(r.score, 18);
  const fresh = newRound(85);
  assert.equal(press(fresh, 1, 87.99), null);
  assert.equal(fresh.score + fresh.combo + fresh.hits + fresh.missed + fresh.started, 0);
  assert.equal(fresh.closest, null);
  assert.deepEqual(fresh.quotes, []);
  assert.equal(fresh.phase, "countdown");
});

test("countdown and resume offsets preserve score thresholds and deadlines", () => {
  for (const now of [0, 0.234, 3.79, 10.12345, 1000.323]) {
    for (const resumed of [false, true]) {
      for (const [p, points] of [[0.4, 4], [0.84999999, 8], [0.85, 17], [0.95, 19], [1, -15]]) {
        const r = newRound(now, { random: () => 0 });
        update(r, r.resumeAt);
        if (resumed) {
          pause(r, r.resumeAt + 0.2);
          resume(r, now + 7);
          update(r, r.resumeAt);
        }
        const at = r.resumeAt + (1.6 * p - r.offset);
        const result = press(r, 0, at);
        assert.equal(result?.points ?? r.desks[0].last.points, points);
        assert.equal(r.missed, Number(p === 1));
      }
      const r = newRound(now, { random: seeded(3) });
      update(r, r.resumeAt + 45);
      assert.equal(r.phase, "done");
      assert.equal(r.time, 45);
    }
  }
});

test("full catalog, unique paired lines, no clipped translations", () => {
  assert.ok(LINES.length >= 120);
  for (const key of ["zh", "en"]) assert.equal(new Set(LINES.map((x) => x[key])).size, LINES.length);
  for (const { zh, en } of LINES) {
    assert.match(zh, /^[\u4e00-\u9fff]{6,12}$/);
    assert.ok(en.length <= 32 && en.trim() === en, en);
    assert.match(en, /^[a-z][a-z .,'?-]+$/i);
  }
});

test("rapid cuts exhaust 119 slots at most, including 1000 independent seeds", () => {
  for (let seed = 0; seed <= 1000; seed++) {
    const r = newRound(-3, { random: seed ? seeded(seed) : () => 0, language: seed % 2 ? "en" : "zh" });
    const seen = new Set();
    for (let i = 0; i < 4500; i++) {
      const t = i / 100;
      update(r, t);
      const j = r.desks.findIndex(d => d.line);
      if (j < 0) continue;
      const { lineId } = r.desks[j].line;
      assert.ok(!seen.has(lineId));
      seen.add(lineId);
      assert.equal(press(r, j, t).points, 0);
    }
    update(r, 45);
    assert.equal(r.started, seen.size);
    assert.equal(r.hits, r.started);
    assert.equal(r.quotes.length, 0);
    assert.equal(r.phase, "done");
    assert.ok(seen.size <= 119);
    if (!seed) assert.equal(seen.size, 119);
  }
});

test("UTC key fixes IDs, timing and desk preference across input histories", () => {
  const day = "2026-12-13";
  const a = newRound(-3, { day, random: () => assert.fail("daily drew live randomness") });
  const b = newRound(-3, { day, language: "en" });
  assert.deepEqual(a.plan, b.plan);
  assert.notDeepEqual(a.plan, newRound(-3, { day: "2026-12-14" }).plan);
  assert.notDeepEqual(newRound(0, { random: seeded(1) }).plan, newRound(0, { random: seeded(2) }).plan);
  for (let i = 0; i < 4500; i++) {
    const t = i / 100;
    for (const r of [a, b]) {
      update(r, t);
      for (const { line } of r.desks) {
        if (!line) continue;
        const expected = a.plan[line.id - 1];
        for (const key of ["lineId", "duration", "cooldown"]) assert.equal(line[key], expected[key]);
        assert.equal(line.text, LINES[line.lineId][r.language]);
        assert.deepEqual(expected.order.slice().sort(), [0, 1, 2]);
      }
    }
    if (i % 9 === 0) press(a, i % 7 % 3, t);
  }
  assert.ok(a.started > b.started);
  assert.equal(a.day, day);
});

test("both scripts share first letter and score thresholds, symbols take no beats", () => {
  for (const [id, pair] of LINES.entries()) {
    const make = (language) => {
      const r = newRound(-3, { language, random: () => 0 });
      r.plan[0].lineId = id;
      update(r, 0);
      return r.desks[0].line;
    };
    const zh = make("zh"), en = make("en");
    const first = 1 / pair.zh.length;
    for (const f of [first - 1e-8, first, ...Array.from({length: 101}, (_, i) => i / 100)]) {
      const a = readLine(zh, zh.duration * f), b = readLine(en, en.duration * f);
      assert.equal(a.points, b.points);
      assert.equal(a.bonus, b.bonus);
      assert.equal(!!a.shown, !!b.shown);
      const prefix = fragmentOf(en, b.shown);
      assert.equal(prefix.replace(/[^a-z]/gi, "").length, b.shown);
      if (prefix) assert.match(prefix, /[a-z]$/i);
      if (f < 1) assert.ok(b.left > 0);
    }
  }
});

test("repeated prefixes keep only their best cut, by remainder then progress", () => {
  const r = playing();
  for (const [i, [text, p]] of [
    ["大家都先别走", .52], ["大家都先坐好", .56], ["新来的记得带笔", .84],
    ["立即下班就好了", .94], ["大家都去加班", .61],
  ].entries()) {
    update(r, i * 2);
    const j = r.desks.findIndex(d => d.line);
    const line = r.desks[j].line;
    line.text = text;
    press(r, j, line.start + line.duration * p);
  }
  assert.deepEqual(r.quotes.map(q => q.fragment), ["立即下班就好", "新来的记得", "大家都"]);
  assert.ok(r.quotes[2].p > .6);
});

test("concurrency changes on the exact 15 and 30 second marks", () => {
  for (const [t, limit] of [[0, 1], [14.999999, 1], [15, 2], [29.999999, 2], [30, 3]]) {
    assert.equal(limitAt(t), limit);
  }
});

test("daily version one pins the first prompt, timing and tie break", () => {
  const r = newRound(-3, { day: "2026-12-13" });
  assert.deepEqual(r.plan[0], {
    lineId: 77, duration: 1.6099603470414878, cooldown: 0.8317827554885298, order: [1, 0, 2],
  });
  update(r, 0);
  assert.equal(r.desks[1].line.lineId, 77);
});
