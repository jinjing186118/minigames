import test from "node:test";
import assert from "node:assert/strict";
import { createClock } from "../kit/clock.js";
import { TYPES, advance, draw, finish, gaps, hang, points, sag, score, start } from "../g/clothesline/rules.js";

const table = [
  ["socks", "袜子", 1, 15, 20], ["shirt", "T恤", 2, 30, 25], ["towel", "毛巾", 2, 40, 20],
  ["jeans", "牛仔裤", 4, 55, 15], ["sheet", "床单", 3, 70, 10], ["quilt", "湿棉被", 6, 60, 10],
];
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function round(...types) {
  const r = start(() => 0);
  r.queue.splice(0, types.length, ...types);
  return r;
}

test("six distributions, including exact boundaries, and seven independent draws", () => {
  let pos = 0;
  for (const [type, name, weight, length, chance] of table) {
    assert.deepEqual(TYPES[type], { name, weight, length, chance });
    assert.equal(draw(pos / 100), type);
    for (let i = 0; i < chance; i++) assert.equal(draw((pos++ + 0.5) / 100), type);
    assert.equal(draw(pos / 100 - Number.EPSILON), type);
  }
  assert.equal(pos, 100);
  let n = 0;
  const values = [0, 0.2, 0.45, 0.65, 0.8, 0.9, 0.99];
  assert.deepEqual(start(() => values[n++]).queue, [...table.map(row => row[0]), "quilt"]);
  assert.equal(n, 7);
});

test("all 42 first hangs are safe at the peak and score by weight", () => {
  for (const [type, , w, length] of table) {
    for (let i = 1; i <= 7; i++) {
      const r = hang(round(type), i, 0);
      const drop = 4 * w * i * (8 - i) / 16;
      assert.equal(sag(r.hung, 0), 0);
      assert.equal(sag(r.hung, 8), 0);
      assert.equal(sag(r.hung, i, 0), 0);
      assert.equal(sag(r.hung, i, 0.2), drop * 1.25);
      assert.equal(sag(r.hung, i, 0.4), drop);
      const end = finish(r, 1);
      assert.equal(end.minimum, 100 - length - drop * 1.25);
      assert.ok(end.minimum > 0);
      assert.equal(score(end), w * 10);
    }
  }
});

test("invalid, occupied and late slots do not consume another garment", () => {
  const r = hang(round("jeans", "shirt"), 7, 1);
  for (const slot of [0, 8, 1.5, 7, NaN, "1"]) assert.deepEqual(hang(r, slot, 1), r);
  assert.equal(hang(r, 1, 45).reason, "timeout");
  assert.equal(hang(r, 1, 46).hung.length, 1);
  assert.equal(hang(r, 2, 0).hung[1].at, 1);
});

test("an old sheet touches at the exact peak, even with an immediate finish", () => {
  const base = hang(round("sheet", "quilt"), 3, 0);
  const bad = hang(base, 2, 0.6);
  assert.deepEqual(gaps(bad.hung, 0.8), [0, 10]);
  const locked = finish(bad, 0.61);
  assert.equal(locked.phase, "settling");
  assert.equal(hang(locked, 1, 0.62).hung.length, 2);
  const loss = advance(locked, 46);
  assert.equal(loss.reason, "mud");
  assert.equal(loss.minimum, 0);
  assert.equal(loss.time, 0.8);
  assert.equal(score(loss), 0);
  assert.equal(points(loss), 90);
  assert.equal(finish(loss, 50), loss);
  const safe = advance(hang(base, 1, 0.6), 2);
  assert.equal(safe.minimum, 9.375);
  assert.ok(gaps(safe.hung, 2)[0] > safe.minimum);
  assert.equal(score(finish(safe, 2)), 90);
});

test("seven socks lock, settle, then pay 70 with no eighth draw", () => {
  let r = round();
  for (let i = 1; i <= 7; i++) {
    r = hang(r, i, 0);
    assert.equal(r.queue.length, 7 - i);
  }
  assert.equal(r.phase, "settling");
  assert.equal(finish(r, 0.1).reason, "full");
  assert.equal(hang(r, 2, 0.3).hung.length, 7);
  const end = advance(r, 1);
  assert.equal(end.time, 0.4);
  assert.equal(end.minimum, 65);
  assert.equal(end.phase, "done");
  assert.equal(score(end), 70);
});

test("a final peak crosses before returning above mud, including across a long frame", () => {
  let r = round("socks", "socks", "socks", "socks", "shirt", "sheet", "quilt");
  for (let i = 1; i <= 7; i++) r = hang(r, i, i);
  assert.equal(r.reason, "full");
  assert.equal(gaps(r.hung, 7.2)[5], -0.25);
  assert.equal(gaps(r.hung, 8)[5], 2);
  const loss = advance(r, 50);
  assert.equal(loss.reason, "mud");
  assert.equal(score(loss), 0);
  assert.equal(points(loss), 150);
  close(loss.time, 7 + 0.2 * 11 / 11.25);
  close(gaps(loss.hung, loss.time)[5], 0);
});

test("overlapping rebounds inspect every hem and preserve the minimum at every frame rate", () => {
  for (const step of [1 / 120, 1 / 30, 0.171, 2]) {
    let r = round("quilt", "shirt", "towel");
    const actions = [[2, 0], [5, 0.08], [7, 0.11]];
    for (const [slot, at] of actions) r = hang(r, slot, at);
    let minimum = Infinity;
    // Independent piecewise calculation including the intermediate peaks.
    for (const t of [0.11, 0.2, 0.28, 0.31, 0.4, 0.48, 0.51]) {
      for (const [i, length] of [[2, 60], [5, 30], [7, 40]]) {
        let gap = 100 - length;
        actions.forEach(([j, at], k) => {
          const age = t - at;
          const factor = age < 0.2 ? 6.25 * age : Math.max(1, 1.5 - 1.25 * age);
          gap -= 4 * [6, 2, 2][k] * factor * Math.min(i, j) * (8 - Math.max(i, j)) / 16;
        });
        close(gaps(r.hung, t)[actions.findIndex(([slot]) => slot === i)], gap);
        minimum = Math.min(minimum, gap);
      }
    }
    r = finish(r, 0.12);
    for (let t = 0.12; t < 1; t += step) r = advance(r, t);
    r = advance(r, 50);
    close(r.minimum, minimum);
    close(r.time, 0.51);
    assert.equal(r.reason, "finish");
    assert.equal(score(r), 100);
  }
});

test("first hit between simultaneous peaks is invariant under frame subdivision", () => {
  const pair = hang(hang(round("quilt", "quilt"), 4, 0), 3, 0.04);
  for (const step of [1 / 120, 0.08, 0.5, 50]) {
    let r = pair;
    for (let t = step; r.phase !== "done"; t += step) r = advance(r, t);
    assert.equal(r.reason, "mud");
    close(r.time, (40 / 6.25 + 18 * 0.04) / (24 + 18));
    close(gaps(r.hung, r.time)[0], 0);
  }
});

test("a long garment can hit as soon as it is clipped", () => {
  const a = hang(hang(round("quilt", "jeans", "sheet"), 3, 0), 5, 1);
  const b = hang(a, 4, 1.2);
  assert.equal(b.reason, "mud");
  assert.equal(b.time, 1.2);
  assert.equal(points(b), 130);
});

test("empty finish, timeout, pending rebound after deadline and fresh restart", () => {
  const empty = finish(round(), 0);
  assert.equal(empty.minimum, null);
  assert.equal(score(empty), 0);
  assert.equal(empty.phase, "done");
  assert.equal(finish(round(), 45).reason, "timeout");
  const r = hang(round(), 1, 44.99);
  const locked = hang(r, 2, 45);
  assert.equal(locked.hung.length, 1);
  assert.equal(locked.phase, "settling");
  const end = advance(locked, 60);
  assert.equal(end.reason, "timeout");
  close(end.time, 45.39);
  assert.equal(score(end), 10);
  const late = hang(hang(round("sheet", "quilt"), 3, 0), 2, 44.99);
  assert.equal(advance(late, 50).reason, "mud");
  const fresh = start(() => 0.95);
  assert.equal(fresh.minimum, null);
  assert.equal(fresh.time, 0);
  assert.equal(fresh.lockedAt, null);
  assert.equal(fresh.reason, null);
  assert.equal(score(fresh), 0);
  assert.deepEqual(fresh.queue, Array(7).fill("quilt"));
});

test("frames and input share the deadline after a nonzero clock origin", t => {
  // createClock only needs a visibility listener. Drive it with browser timestamps in ms.
  globalThis.document = { addEventListener() {} };
  t.after(() => { delete globalThis.document; });
  for (const step of [500, 1000 / 60, 1000 / 120, 16, 20]) {
    for (const elapsed of [44999, 44999.999, 45000, 45001]) {
      const clock = createClock();
      const startStamp = 1234.5;
      clock.frame(50);
      for (let stamp = 50 + step; stamp < startStamp - 1; stamp += step) clock.frame(stamp);
      // Play can fall between frames. Keep even the longest interval within the clock cap.
      clock.frame(startStamp - 1);
      const origin = clock.timeOf({ timeStamp: startStamp });
      assert.ok(origin > 0);
      for (let n = 1; n * step - 1 < elapsed; n++) clock.frame(startStamp + n * step - 1);
      const stamp = startStamp + elapsed;
      const input = clock.timeOf({ timeStamp: stamp }) - origin;
      clock.frame(stamp);
      const frame = clock.time - origin;
      for (const time of [input, frame]) {
        const r = round("socks", "shirt");
        const early = elapsed < 45000;
        assert.equal(advance(r, time).phase, early ? "playing" : "done");
        assert.equal(finish(r, time).reason, early ? "finish" : "timeout");
        const placed = hang(r, 4, time);
        assert.equal(placed.hung.length, early ? 1 : 0);
        const locked = hang(placed, 5, 45);
        assert.equal(locked.reason, "timeout");
        assert.equal(locked.phase, early ? "settling" : "done");
        const end = advance(locked, 46);
        assert.equal(score(end), early ? 10 : 0);
        close(end.time, early ? elapsed / 1000 + 0.4 : 45);
      }
    }
  }
});
