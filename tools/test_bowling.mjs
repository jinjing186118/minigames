import assert from "node:assert/strict";
import { test } from "node:test";
import {
  atTime, BALL_LIMIT, cancel, judgeRoll, LANE_EDGE, newRound,
  pins, powerAt, press, release, ROUND_SECONDS, SWEET_SPOT,
} from "../g/bowling/rules.js";
import { impactPlan } from "../g/bowling/scene.js";

function roll(round, start, hold = SWEET_SPOT) {
  const locked = press(round, start);
  const charged = press(locked, start + 0.2);
  return release(charged, charged.chargeAt + hold);
}

test("power travels up and back; releases around the sweet spot hook in opposite directions", () => {
  assert.deepEqual([0, 0.5, 1, 1.5, 2, 2.5].map(powerAt), [0, 0.5, 1, 0.5, 0, 0.5]);
  assert.equal(judgeRoll(0, SWEET_SPOT).hook, 0);
  assert.ok(judgeRoll(0, SWEET_SPOT - 0.1).hook < 0);
  assert.ok(judgeRoll(0, SWEET_SPOT + 0.1).hook > 0);
});

test("the same input yields the same pins; a center strike, partial hit and gutter are distinct", () => {
  const strike = judgeRoll(0, SWEET_SPOT);
  assert.deepEqual(strike, judgeRoll(0, SWEET_SPOT));
  assert.deepEqual(strike.pinIds, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const partial = judgeRoll(0.4, SWEET_SPOT);
  assert.ok(partial.pinIds.length > 0 && partial.pinIds.length < 10);
  const gutter = judgeRoll(LANE_EDGE, SWEET_SPOT);
  assert.equal(gutter.gutter, true);
  assert.deepEqual(gutter.pinIds, []);
});

test("aim and charge require separate presses; a canceled charge leaves aim locked", () => {
  const initial = newRound(0);
  const locked = press(initial, 0.17);
  assert.equal(locked.phase, "ready");
  assert.equal(release(locked, 0.25), locked);
  const charged = press(locked, 0.45);
  assert.equal(charged.phase, "power");
  assert.deepEqual(cancel(charged), locked);
  assert.equal(release(charged, 1.26).phase, "roll");
});

test("the visual path stops at standing pins and leaves the judged result intact", () => {
  const weak = judgeRoll(0.6, 0.28);
  assert.deepEqual(weak.pinIds, []);
  assert.equal(impactPlan(weak).path.travel, 0);

  const partial = judgeRoll(0.45, 0.5);
  const { path, contacts, stop, settledAt, returnAt } = impactPlan(partial);
  assert.deepEqual(partial.pinIds, [0]);
  assert.deepEqual(contacts.map(pin => pin.id), partial.pinIds);
  assert.ok(path.travel > 0 && path.travel < 1);
  // Check both the initial contact and where the ball comes to rest.
  for (const shot of [partial, judgeRoll(0.5, 0.56), judgeRoll(-0.46, 0.73)]) {
    const { contact, dx, dz, travel } = impactPlan(shot).path;
    for (const [id, pin] of pins.entries()) {
      if (shot.pinIds.includes(id)) continue;
      const x = contact.x - pin.x;
      const z = contact.z + 10 + pin.back;
      assert.ok(Math.hypot(x, z) >= 0.375 - 1e-9);
      assert.ok(Math.hypot(x + dx * travel, z + dz * travel) >= 0.375 - 1e-9);
    }
  }
  assert.ok(contacts.every(pin => stop + pin.delay + pin.duration <= settledAt));
  assert.ok(returnAt >= settledAt);
  assert.equal(impactPlan(judgeRoll(0, SWEET_SPOT)).path.travel, 1);
  assert.equal(impactPlan(judgeRoll(LANE_EDGE, SWEET_SPOT)).path.travel, 1);
});

test("the tenth roll settles with fresh racks and the result is independent of frame sampling", () => {
  function play(hz) {
    let round = newRound(0);
    for (let i = 0; i < BALL_LIMIT; i += 1) {
      const start = round.aimAt;
      round = roll(round, start);
      const { beganAt, resetAt } = round.shot;
      if (hz) {
        for (let time = beganAt; time < resetAt; time += 1 / hz) round = atTime(round, time);
      }
      round = atTime(round, resetAt);
    }
    return round;
  }
  const batched = play(0);
  assert.deepEqual(play(24), batched);
  assert.deepEqual(play(144), batched);
  assert.equal(batched.phase, "done");
  assert.equal(batched.endedBy, "balls");
  assert.equal(batched.score, 100);
  assert.equal(batched.strikes, 10);
  assert.equal(atTime(batched, ROUND_SECONDS), batched);
});

test("the timer counts a hit at the deadline but not one still rolling after it", () => {
  const last = roll(newRound(0), ROUND_SECONDS - 2);
  const onTime = atTime({ ...last, deadline: last.shot.impactAt }, last.shot.impactAt);
  assert.equal(onTime.endedBy, "time");
  assert.equal(onTime.results.length, 1);

  const late = atTime({ ...last, deadline: last.shot.impactAt - 0.001 }, ROUND_SECONDS);
  assert.equal(late.endedBy, "time");
  assert.deepEqual(late.results, []);
  assert.equal(late.score, 0);
  assert.equal(late.shot, null);
  assert.equal(press(newRound(0), ROUND_SECONDS).phase, "done");
});
