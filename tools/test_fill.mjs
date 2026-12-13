import test from "node:test";
import assert from "node:assert/strict";
import {
  BRIM, MENISCUS, afterLettingGo, dailyRecord, dailyScore, dailyTarget, judge, whileHolding,
} from "../g/fill/rules.js";

test("UTC marks repeat across clients, move every day and are reachable in one pour", () => {
  assert.equal(dailyTarget("2026-12-13"), 95);
  assert.equal(dailyTarget("2026-12-14"), 67);
  const marks = new Set();
  let previous;
  for (let i = 0; i < 800; i++) {
    const date = new Date(Date.UTC(2023, 11, 31 + i)).toISOString().slice(0, 10);
    const target = dailyTarget(date);
    marks.add(target);
    assert.equal(target, dailyTarget(date));
    assert.ok(target >= 60 && target <= 104);
    if (previous) assert.ok(Math.abs(previous - target) >= 17);
    previous = target;

    // At full flow the ramp costs 7.5 mm and the trickle adds 3.75 mm.
    const held = whileHolding((target + 3.75) / 30);
    const final = afterLettingGo(held.level, held.flow, 1);
    assert.equal(final.still, true);
    assert.deepEqual(dailyScore(final.level, target), { outcome: "exact", gap: 0 });
  }
  assert.equal(marks.size, 45);
});

test("score the settled water to the nearest hundredth, on either side of the mark", () => {
  const held = whileHolding(3);
  assert.equal(held.level, 82.5);
  const final = afterLettingGo(held.level, held.flow, 0.25);
  assert.deepEqual(final, { level: 86.25, flow: 0, still: true });
  assert.deepEqual(dailyScore(final.level, 85), { outcome: "above", gap: 1.25 });
  assert.deepEqual(dailyScore(84.123, 85), { outcome: "below", gap: 0.88 });
  assert.deepEqual(dailyScore(84.999, 85), { outcome: "exact", gap: 0 });
});

test("surface tension holds at the classic limit, beyond it both modes spill", () => {
  const limit = BRIM + MENISCUS;
  assert.equal(judge(BRIM), "short");
  assert.equal(judge(limit), "dome");
  assert.equal(dailyScore(limit, 100).outcome, "above");
  assert.equal(judge(limit + 0.001), "flood");
  assert.deepEqual(dailyScore(limit + 0.001, 100), { outcome: "flood", gap: null });
});

test("a spill checks in once, only better scores replace a daily best including zero", () => {
  const date = "2026-12-31";
  const first = dailyRecord(null, date, null);
  assert.deepEqual(first, { date, best: null, streak: 1 });
  const best = dailyRecord(first, date, 1.22);
  assert.deepEqual(best, { date, best: 1.22, streak: 1 });
  assert.deepEqual(dailyRecord(best, date, 3), best);
  assert.deepEqual(dailyRecord(best, date, null), best);
  const exact = dailyRecord(best, date, 0);
  assert.equal(exact.best, 0);
  assert.deepEqual(dailyRecord(exact, date, 1), exact);
  assert.deepEqual(dailyRecord(exact, "2027-01-01", null), { date: "2027-01-01", best: null, streak: 2 });
});

test("streak crosses leap day, resets after a missed day and starts a fresh best", () => {
  const before = dailyRecord(null, "2028-02-28", 0);
  const leap = dailyRecord(before, "2028-02-29", 9);
  assert.deepEqual(leap, { date: "2028-02-29", best: 9, streak: 2 });
  assert.equal(dailyRecord(leap, "2028-03-01", 2).streak, 3);
  assert.deepEqual(dailyRecord(leap, "2028-03-02", 2), { date: "2028-03-02", best: 2, streak: 1 });
});
