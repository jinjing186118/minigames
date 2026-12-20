// Fill It to the Brim: hold to pour, let go to stop. One pour per round.
import { openGamePage, gameIsVisible } from "../../kit/gamepage.js";
import { createStage3D } from "../../kit/stage3d.js";
import { createClock, everyFrame } from "../../kit/clock.js";
import { say } from "../../kit/l10n.js";
import { record, isLocal } from "../../kit/telemetry.js";
import { soundOut, ping, noiseSource } from "../../kit/sound.js";
import * as rules from "./rules.js";
import { createPourScene } from "./scene.js";

const SLUG = "fill";
const FLOOD_SECONDS = 2.2;
const SETTLE_SECONDS = 0.25;
const RESULT_KEY_DELAY = 0.4; // a key still held from the pour must not restart the round
const DAILY_KEY = "deskbreak.fill.daily";

const clock = createClock();
const round = { number: 0 };
let playDaily = false;
let unsaved = null;
let wideShot = false; // cover images keep the whole scene in frame
resetRound("title");

function resetRound(phase) {
  Object.assign(round, {
    phase, // "title" → "pour" → ("flood" →) "done"
    date: null,
    target: null,
    owner: null,
    pressedAt: null,
    releasedAt: null,
    levelAtRelease: 0,
    flowAtRelease: 0,
    settledAt: null,
    floodAt: null,
    flowAtFlood: 0,
    level: 0,
    flow: 0,
    outcome: null,
    gap: 0,
    doneAt: null,
    duck: false,
  });
}

const page = openGamePage(SLUG, { onPlay: beginRound, onRetry: beginRound });
const modes = page && installModes();
if (page) start();

function beginRound() {
  if (round.phase !== "title" && round.phase !== "done") return;
  resetRound("pour");
  if (playDaily) {
    // Lock the calendar at entry. Only the game clock drives the pour.
    round.date = new Date().toISOString().slice(0, 10);
    round.target = rules.dailyTarget(round.date);
  } else {
    round.duck = Math.random() < rules.DUCK_ODDS;
  }
  modes.prepare();
  round.number += 1;
  record(round.number === 1 ? "play" : "replay", { game: SLUG, round: round.number });
}

function installModes() {
  const play = page.root.querySelector(".game__play");
  const choices = document.createElement("div");
  choices.className = "fill-choices";
  const dailyName = say({ zh: "每日挑战", en: "Daily Challenge" });
  const daily = document.createElement("button");
  daily.type = "button";
  daily.className = "fill-daily";
  daily.textContent = dailyName;
  play.before(choices);
  choices.append(play, daily);
  // The title already starts a round on any non-link click. Let it do that
  // once, after the button has selected the mode.
  daily.addEventListener("click", () => {
    if (round.phase === "title") playDaily = true;
  });

  const change = document.createElement("button");
  change.type = "button";
  change.className = "fill-switch";
  page.root.querySelector(".game__actions").after(change);
  change.addEventListener("click", () => {
    if (!page.resultOpen) return;
    playDaily = !playDaily;
    page.retry();
  });

  const date = document.createElement("p");
  date.className = "fill-date";
  page.root.querySelector(".game__headline").before(date);
  const stats = document.createElement("p");
  stats.className = "fill-stats";
  page.root.querySelector(".game__caption").after(stats);
  const hint = document.createElement("p");
  hint.className = "hint";
  const once = document.createElement("small");
  const history = document.createElement("p");
  history.className = "fill-history";
  const flow = document.createElement("div");
  flow.className = "fill-flow";
  flow.setAttribute("role", "status");
  const action = document.createElement("strong");
  const detail = document.createElement("span");
  flow.append(action, detail);
  page.hud.append(hint, history, flow);
  hint.hidden = history.hidden = flow.hidden = true;

  function feedback(state, event) {
    flow.hidden = !state;
    if (!state) return;
    const pouring = state === "holding";
    flow.classList.toggle("fill-flow--holding", pouring);
    action.textContent = pouring ? say({ zh: "正在倒水", en: "Pouring" }) : say({ zh: "已松手", en: "Released" });
    detail.textContent = pouring ? "" : state === "tail"
      ? say({ zh: "余水仍在落下", en: "Water still falling" })
      : say({ zh: "水面已静止", en: "Water settled" });
    // Move once if the initial touch covers the cue. Keep its position through release.
    if (event?.pointerType === "touch") {
      const box = flow.getBoundingClientRect();
      if (event.clientX >= box.left - 32 && event.clientX <= box.right + 32 &&
          event.clientY >= box.top - 32 && event.clientY <= box.bottom + 32) {
        flow.style.transform = `translateY(-${Math.max(0, Math.min(96, box.top - 52))}px)`;
      }
    }
  }

  function prepare() {
    // Clear the old card's focus even if the browser hasn't painted its removal yet.
    const focused = document.activeElement;
    if (page.root.contains(focused) && focused.closest("[hidden]")) focused.blur();
    feedback(null);
    flow.style.transform = "";
    // A lower daily mark brings the rim higher in the close-up.
    const gap = rules.BRIM - (round.target ?? rules.BRIM);
    flow.style.setProperty("--rim-space", Math.max(29, gap + 5) + "cqw");
    page.root.classList.toggle("fill--daily", playDaily);
    change.textContent = playDaily ? say({ zh: "玩经典模式", en: "Play Classic" }) : dailyName;
    hint.hidden = false;
    history.hidden = true;
    if (playDaily) {
      const target = round.target;
      date.textContent = say({ zh: `每日挑战 · ${round.date} UTC`, en: `Daily · ${round.date} UTC` });
      once.textContent = say({ zh: "按住倒水，提前一点松手", en: "Hold to pour. Let go a little early." });
      hint.replaceChildren(say({ zh: `对准红线 · ${target} mm`, en: `Aim for the red line · ${target} mm` }), once);
      const saved = readDaily();
      history.textContent = saved?.date === round.date ? statsText(saved) : date.textContent;
      history.hidden = false;
    } else {
      once.textContent = say({ zh: "只能倒一次", en: "You only get one pour" });
      hint.replaceChildren(say({ zh: "按住倒水，提前一点松手", en: "Hold to pour. Release early." }), once);
    }
  }
  return { prepare, feedback, hint, history, stats };
}

function readDaily() {
  if (unsaved) return unsaved;
  try {
    const saved = JSON.parse(localStorage.getItem(DAILY_KEY));
    if (typeof saved?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(saved.date) && Number.isFinite(Date.parse(saved.date))
      && Number.isSafeInteger(saved.streak) && saved.streak > 0
      && (saved.best === null || (Number.isFinite(saved.best) && saved.best >= 0))) return saved;
  } catch {
    // Storage can be denied, or an old record may be unreadable.
  }
  return null;
}

function saveDaily() {
  const previous = readDaily();
  const result = rules.dailyRecord(previous, round.date, round.gap);
  if (result === previous && !unsaved) return result;
  // A tab finishing yesterday's challenge must not replace today's record.
  if (previous && previous.date > round.date) return result;
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(result));
    unsaved = null;
  } catch {
    unsaved = result;
  }
  return result;
}

/* ---- input ---- */

function press(event) {
  if (round.phase !== "pour" || round.pressedAt !== null) return false;
  round.owner = event?.pointerId ?? event?.code ?? null;
  round.pressedAt = clock.timeOf(event);
  modes.hint.hidden = modes.history.hidden = true;
  modes.feedback("holding", event);
  return true;
}

function letGo(event) {
  if (round.phase !== "pour" || round.pressedAt === null || round.releasedAt !== null) return;
  round.releasedAt = Math.max(round.pressedAt, clock.timeOf(event));
  const held = rules.whileHolding(round.releasedAt - round.pressedAt);
  round.levelAtRelease = held.level;
  round.flowAtRelease = held.flow;
  round.owner = null;
  modes.feedback("tail");
}

function listen() {
  const { view } = page;
  const card = page.root.querySelector(".game__card");
  const settling = () => card.classList.contains("game__card--settling");
  // Keep keyboard focus out for exactly as long as the page blocks taps.
  let guardStart = 0, guardEnd = 0;
  const earlyTouches = new Set();
  new MutationObserver(() => {
    card.inert = settling();
    const stamp = new Event("change").timeStamp;
    if (card.inert) {
      guardStart = stamp;
      guardEnd = 0;
      earlyTouches.clear();
    } else {
      guardEnd = stamp;
    }
  }).observe(card, { attributes: true, attributeFilter: ["class"] });

  // A tap queued during settling can reach the button after it unlocks.
  // Suppress only that touch's click at lift, leaving scrolling and keyboard activation intact.
  card.addEventListener("touchstart", (event) => {
    if (!event.isTrusted || event.timeStamp < guardStart || event.timeStamp >= guardEnd) return;
    for (const touch of event.changedTouches) earlyTouches.add(touch.identifier);
  }, { passive: true });
  function finishTouch(event) {
    for (const touch of event.changedTouches) {
      if (earlyTouches.delete(touch.identifier) && event.type === "touchend" && event.cancelable) {
        event.preventDefault();
      }
    }
  }
  card.addEventListener("touchend", finishTouch, { passive: false });
  card.addEventListener("touchcancel", finishTouch);
  // Inert alone does not stop a programmatic click.
  card.addEventListener("click", (event) => {
    if (!settling()) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  // A held key may still be repeating when focus moves onto the card.
  card.addEventListener("keydown", (event) => {
    if (event.repeat && (event.code === "Space" || event.key === "Enter")) event.preventDefault();
  });

  // Touching the viewport edge counts as intersecting even with no pixels visible.
  function releaseHiddenControl() {
    const control = document.activeElement;
    if (!page.root.contains(control) || !control.matches("button, a")) return;
    const { top, bottom, left, right } = control.getBoundingClientRect();
    if (bottom <= 0 || top >= innerHeight || right <= 0 || left >= innerWidth) control.blur();
  }
  addEventListener("scroll", releaseHiddenControl, { passive: true });
  addEventListener("resize", releaseHiddenControl);

  // Capture can outlive the pour if the glass spills before the player lets go.
  const captured = new Set();
  view.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    if (press(event)) {
      view.setPointerCapture(event.pointerId);
      captured.add(event.pointerId);
    }
  });
  function endPointer(event) {
    if (event.type !== "pointermove") captured.delete(event.pointerId);
    if (event.pointerId === round.owner) letGo(event);
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) view.addEventListener(type, endPointer);
  // With a second mouse button down, releasing the left one emits pointermove.
  view.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" && !(event.buttons & 1)) endPointer(event);
  });
  // A touch begun on the view or the settling card's backdrop can generate
  // a delayed click on a result button that only just became interactive.
  const result = page.root.querySelector(".game__result");
  page.root.addEventListener("touchend", (event) => {
    if (page.resultOpen && event.cancelable && (view.contains(event.target) || event.target === result)) {
      event.preventDefault();
    }
  }, { passive: false });
  function interrupt(event) {
    letGo(event);
    // A pointer released in another tab may never send pointerup here.
    for (const id of captured) {
      if (view.hasPointerCapture(id)) view.releasePointerCapture(id);
    }
    captured.clear();
  }
  addEventListener("blur", interrupt);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) interrupt(null);
  });

  const pourKey = (event) => (event.code === "Space" && !event.shiftKey) || event.code === "Enter";
  const onControl = (event) => event.target instanceof Element && event.target.closest("a, button, input, textarea, select, [contenteditable]");
  addEventListener("keydown", (event) => {
    if (round.phase === "title" || !pourKey(event) || onControl(event) || !gameIsVisible(page.root)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (round.phase === "done") {
      if (!settling() && clock.time - round.doneAt > RESULT_KEY_DELAY) page.retry();
    } else press(event);
  });
  addEventListener("keyup", (event) => {
    if (event.code === round.owner) letGo(event);
  });
}

/* ---- rules over time ---- */

function update() {
  const now = clock.time;
  if (round.phase === "pour" && round.pressedAt !== null) {
    if (round.releasedAt === null) {
      Object.assign(round, rules.whileHolding(Math.max(0, now - round.pressedAt)));
    } else {
      const after = rules.afterLettingGo(round.levelAtRelease, round.flowAtRelease, Math.max(0, now - round.releasedAt));
      round.level = after.level;
      round.flow = after.flow;
      if (after.still && !rules.overflows(round.level)) {
        if (round.settledAt === null) {
          round.settledAt = now;
          modes.feedback("still");
        }
        if (now - round.settledAt >= SETTLE_SECONDS) finish();
      }
    }
    if (round.phase === "pour" && rules.overflows(round.level)) {
      round.phase = "flood";
      round.owner = null;
      modes.feedback(null);
      round.floodAt = now;
      round.flowAtFlood = round.flow;
      splashSound();
    }
  } else if (round.phase === "flood") {
    const since = now - round.floodAt;
    round.flow = Math.max(0, round.flowAtFlood - rules.TAPER * since);
    if (since >= FLOOD_SECONDS) finish();
  }
}

function celebrate() {
  return round.phase === "done" && round.outcome !== "flood" && (round.outcome === "dome" || round.gap < 1);
}

function finish() {
  modes.feedback(null);
  round.phase = "done";
  round.flow = 0;
  if (round.date) {
    Object.assign(round, rules.dailyScore(round.level, round.target));
    modes.stats.textContent = statsText(saveDaily());
  } else {
    round.outcome = rules.judge(round.level);
    round.gap = rules.gapToBrim(round.level);
  }
  round.doneAt = clock.time;
  if (round.outcome !== "flood") doneSound(celebrate());
  record("result", { game: SLUG, outcome: round.outcome, duck: round.duck, round: round.number });
  page.showResult(round.date ? dailyTexts() : resultTexts());
}

function statsText({ best, streak }) {
  const score = best === null ? "—" : `${best.toFixed(2)} mm`;
  return say({
    zh: `今日最佳 ${score} · 连续打卡 ${streak} 天`,
    en: `Best ${score} · ${streak}-day streak`,
  });
}

function dailyTexts() {
  const spill = round.outcome === "flood";
  const headline = spill ? say({ zh: "溢出了", en: "Spilled" }) : `${round.gap.toFixed(2)} mm`;
  const caption = {
    below: say({ zh: "低于目标刻度", en: "below the mark" }),
    above: say({ zh: "高于目标刻度", en: "above the mark" }),
    exact: say({ zh: "正中目标刻度！", en: "Right on the mark!" }),
    flood: say({ zh: "本局没有成绩", en: "No score this round" }),
  }[round.outcome];
  const shareText = say({
    zh: `倒满 · 每日挑战 ${round.date} UTC｜${spill ? headline : `误差 ${headline}`} #倒满`,
    en: `Daily Challenge · ${round.date} UTC · ${spill ? headline : `${headline} off the mark`} #FillItToTheBrim`,
  });
  return { headline, caption, shareText };
}

function resultTexts() {
  const mm = round.gap.toFixed(2);
  const duckLine = round.duck
    ? say({ zh: "，杯子里还漂着一只鸭子", en: ", with a duck floating in the glass" })
    : "";
  const tag = say({ zh: " #倒满", en: " #FillItToTheBrim" });
  const texts = {
    short: {
      headline: `${mm} mm`,
      caption: say({ zh: "离杯口还差这么多", en: "below the brim" }),
      share: say({ zh: `倒到离杯口只差 ${mm}mm`, en: `Poured to ${mm}mm below the brim` }),
    },
    dome: {
      headline: `+${mm} mm`,
      caption: say({ zh: "高出杯口，表面张力撑住了", en: "above the brim, held by surface tension" }),
      share: say({
        zh: `水面高出杯口 ${mm}mm，表面张力撑住了`,
        en: `${mm}mm above the brim, held by surface tension`,
      }),
    },
    flood: {
      headline: say({ zh: "溢出了", en: "Spilled" }),
      caption: say({ zh: "水漫了一桌", en: "The table is flooded" }),
      share: say({ zh: "倒过头了，水漫了一桌", en: "Overfilled it and flooded the table" }),
    },
  }[round.outcome];
  return { headline: texts.headline, caption: texts.caption, shareText: texts.share + duckLine + tag };
}

/* ---- sound ---- */

let pourSound = null;

function pourSoundStep() {
  const out = soundOut();
  if (!out) return;
  if (!pourSound) {
    const source = noiseSource({ loop: true });
    const tone = out.context.createBiquadFilter();
    tone.type = "bandpass";
    tone.Q.value = 1.4;
    const volume = out.context.createGain();
    volume.gain.value = 0;
    source.connect(tone).connect(volume).connect(out.bus);
    source.start();
    pourSound = { tone, volume };
  }
  const now = out.context.currentTime;
  // The pitch climbs as the glass fills, the way a real glass sounds.
  pourSound.volume.gain.setTargetAtTime(0.22 * (round.flow / rules.FULL_FLOW), now, 0.02);
  pourSound.tone.frequency.setTargetAtTime(500 + 1900 * Math.min(1, round.level / rules.BRIM), now, 0.05);
}

function doneSound(perfect) {
  ping(988, { length: 0.25, level: 0.14 });
  ping(1319, { delay: 0.1, length: 0.7, level: 0.14 });
  if (perfect) ping(1760, { delay: 0.22, length: 0.5, level: 0.11 });
}

function splashSound() {
  const out = soundOut();
  if (!out) return;
  const source = noiseSource();
  const muffle = out.context.createBiquadFilter();
  muffle.type = "lowpass";
  muffle.frequency.value = 900;
  const volume = out.context.createGain();
  volume.gain.setValueAtTime(0.5, out.context.currentTime);
  volume.gain.setTargetAtTime(0, out.context.currentTime, 0.35);
  source.connect(muffle).connect(volume).connect(out.bus);
  source.start();
  ping(220, { length: 0.6, level: 0.12, wave: "triangle" });
}

/* ---- picture ---- */

function start() {
  const stage = createStage3D(page.view, { background: 0xe9dcc8 });
  const show = stage ? createPourScene(stage) : () => {};

  function draw(elapsed) {
    const flooding = round.phase === "flood" || round.outcome === "flood";
    const wet = round.phase === "flood" ? Math.min(1, (clock.time - round.floodAt) / 1.6) : flooding ? 1 : 0;
    show(
      {
        level: Math.min(round.level, rules.BRIM + rules.MENISCUS),
        target: round.target,
        flow: round.flow,
        tilted: round.flow > 0 || (round.phase === "pour" && round.pressedAt !== null && round.releasedAt === null),
        away: round.phase === "done",
        wet,
        duck: round.duck && round.phase !== "title",
        closeUp: !flooding && !wideShot,
        celebrate: celebrate(),
        time: clock.time,
      },
      elapsed,
    );
    pourSoundStep();
  }

  listen();
  everyFrame(clock, (elapsed) => {
    update();
    draw(elapsed);
  }, page.root, () => {
    letGo(null);
    const out = soundOut();
    if (pourSound && out) pourSound.volume.gain.setTargetAtTime(0, out.context.currentTime, 0.02);
  });

  if (isLocal || new URLSearchParams(location.search).has("test")) {
    window.gameTest = testTools(draw);
  }
}

/* ---- for scripted checks and cover images ---- */

function testTools(draw) {
  const advance = (seconds) => {
    const steps = Math.max(1, Math.round(seconds * 60));
    for (let i = 0; i < steps; i += 1) {
      clock.advance(seconds / steps);
      update();
    }
    draw(seconds);
  };
  return {
    snapshot: () => ({ ...round, time: clock.time, resultOpen: page.resultOpen }),
    advance,
    press: () => press(null),
    letGo: () => letGo(null),
    // Ends the current round at a given water level.
    settle(level, { duck = false } = {}) {
      if (round.phase !== "pour") beginRound();
      round.duck = duck;
      press(null);
      round.releasedAt = clock.time;
      round.levelAtRelease = level;
      round.flowAtRelease = 0;
      advance(rules.overflows(level) ? FLOOD_SECONDS + 0.1 : SETTLE_SECONDS + 0.1);
    },
    // A clean mid-pour picture without any text, for the cover image.
    cover() {
      clock.takeOver();
      wideShot = true;
      page.root.classList.add("game--bare");
      resetRound("pour");
      round.pressedAt = clock.time - (rules.BRIM - 6) / rules.FULL_FLOW - rules.FULL_FLOW / rules.RAMP_UP / 2;
      update();
      draw(5);
    },
  };
}
