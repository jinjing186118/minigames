import { openGamePage, gameIsVisible } from "../../kit/gamepage.js";
import { createClock, everyFrame } from "../../kit/clock.js";
import { createStage3D } from "../../kit/stage3d.js";
import { say } from "../../kit/l10n.js";
import { noiseSource, ping, soundOut } from "../../kit/sound.js";
import { isLocal, record } from "../../kit/telemetry.js";
import * as rules from "./rules.js";
import { createBowlingScene } from "./scene.js";

const SLUG = "bowling";
const GUIDE_KEY = "bowling-guide-seen";
const clock = createClock();
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let round = { phase: "title", aim: 0 };
let roundNumber = 0;
let held = null;
let bare = false;
let guideSeen = false;
try { guideSeen = localStorage.getItem(GUIDE_KEY) === "1"; } catch {}
let guide = false;
let lastShot = null;

const page = openGamePage(SLUG, { onPlay: beginRound, onRetry: beginRound });
if (page) start();

function beginRound() {
  held = null;
  round = { ...rules.newRound(clock.time), deadline: Infinity };
  guide = !guideSeen;
  lastShot = null;
  roundNumber += 1;
  page.view.focus({ preventScroll: true });
  record(roundNumber === 1 ? "play" : "replay", { game: SLUG, round: roundNumber });
}

function pinSound(count) {
  if (!count) {
    ping(91, { length: 0.16, level: 0.1, wave: "triangle" });
    return;
  }
  const out = soundOut();
  if (out) {
    const source = noiseSource();
    const filter = out.context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1520;
    const gain = out.context.createGain();
    const now = out.context.currentTime;
    gain.gain.setValueAtTime(0.13 + 0.022 * count, now);
    gain.gain.setTargetAtTime(0, now, 0.038 + count * 0.003);
    source.connect(filter).connect(gain).connect(out.bus);
    source.start(now);
    source.stop(now + 0.33);
    ping(160, { length: 0.19, level: 0.13, wave: "triangle" });
  }
  if (count === rules.pins.length) {
    [523.25, 659.25, 783.99].forEach((note, i) => ping(note, { delay: 0.08 + i * 0.066, length: 0.34, level: 0.12 }));
  }
}

function commit(next) {
  const previous = round;
  round = next;
  if (previous === next) return;
  if (next.results.length > previous.results.length) {
    lastShot = next.shot ?? previous.shot;
    pinSound(next.results.at(-1));
    if (guide) {
      guide = false;
      if (!guideSeen) {
        guideSeen = true;
        try { localStorage.setItem(GUIDE_KEY, "1"); } catch {}
      }
    }
  }
  if (next.phase !== "done" || previous.phase === "done") return;
  held = null;
  const { score, strikes, endedBy, results } = next;
  record("result", { game: SLUG, round: roundNumber, score, strikes, balls: results.length, endedBy });
  page.showResult({
    headline: say({ zh: `${score} 瓶`, en: `${score} ${score === 1 ? "pin" : "pins"}` }),
    caption: say({
      zh: `${strikes} 次全中 · ${results.length}/${rules.BALL_LIMIT} 球`,
      en: `${strikes} ${strikes === 1 ? "strike" : "strikes"} · ${results.length}/${rules.BALL_LIMIT} balls`,
    }),
    shareText: say({
      zh: `🎳 ${score} 瓶 · ${strikes} 次全中 #DeskBreakBowling`,
      en: `🎳 ${score} ${score === 1 ? "pin" : "pins"} · ${strikes} ${strikes === 1 ? "strike" : "strikes"} #DeskBreakBowling`,
    }),
  });
  if (document.activeElement === page.view) {
    page.root.querySelector(".game__result button").focus({ preventScroll: true });
  }
}

function press(now) {
  if (round.phase === "title" || round.phase === "done") return false;
  const next = rules.press(round, now);
  commit(next);
  if (next.phase === "ready") ping(660, { length: 0.08, level: 0.09 });
  return next.phase === "ready" || next.phase === "power";
}

function release(now) {
  let next = rules.release(round, now);
  if (next.phase === "roll" && round.phase === "power") {
    if (next.deadline === Infinity) next = { ...next, deadline: next.shot.beganAt + rules.ROUND_SECONDS };
    lastShot = null;
    ping(78 + next.shot.power * 56, { length: 0.34, level: 0.15, wave: "triangle" });
  }
  commit(next);
}

function cancelInput() {
  held = null;
  round = rules.cancel(round);
}

function listen() {
  const { view } = page;
  view.tabIndex = 0;
  view.setAttribute("role", "region");
  view.setAttribute("aria-label", say({
    zh: "保龄球球道。点击或按空格键和回车键锁定方向，随后按住蓄力，松开出球。",
    en: "Bowling lane. Tap or press Space or Enter to lock aim, then hold and release to bowl.",
  }));
  page.root.querySelector(".game__sound").addEventListener("click", (event) => {
    if (event.detail > 0 && round.phase !== "title" && round.phase !== "done") {
      view.focus({ preventScroll: true });
    }
  });
  view.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || held !== null) return;
    if (!press(clock.timeOf(event))) return;
    view.focus({ preventScroll: true });
    held = event.pointerId;
    view.setPointerCapture(event.pointerId);
  });
  view.addEventListener("pointerup", (event) => {
    if (held !== event.pointerId) return;
    held = null;
    release(clock.timeOf(event));
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    view.addEventListener(type, (event) => {
      if (held === event.pointerId) cancelInput();
    });
  }
  const bowlKey = (event) => event.code === "Space" || event.key === "Enter";
  const onControl = (node) => node instanceof Element && node.closest("a, button, input, textarea, select, [contenteditable]");
  addEventListener("keydown", (event) => {
    if (!bowlKey(event)) return;
    if (round.phase === "done" && event.repeat && event.target instanceof Element && page.root.contains(event.target)) {
      event.preventDefault();
      return;
    }
    if (onControl(event.target) || !gameIsVisible(page.root)) return;
    if (round.phase === "title" || round.phase === "done") return;
    event.preventDefault();
    if (event.repeat || held !== null) return;
    if (press(clock.timeOf(event))) held = event.code;
  });
  addEventListener("keyup", (event) => {
    if (held !== event.code) return;
    held = null;
    release(clock.timeOf(event));
  });
  view.addEventListener("blur", cancelInput);
  addEventListener("blur", cancelInput);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelInput();
  });
}

const messages = {
  aim: say({ zh: "点一下，锁定方向", en: "Tap to lock your aim" }),
  ready: say({ zh: "按住开始蓄力", en: "Hold to build power" }),
  power: say({ zh: "到绿色区域时松手", en: "Release in the green zone" }),
  roll: say({ zh: "球已出手", en: "Ball away" }),
  impact: say({ zh: "准备下一球", en: "Resetting the pins…" }),
};

const guideMessages = {
  aim: say({ zh: "箭头指向中间时，点一下", en: "Tap when the arrow points down the middle" }),
  ready: say({ zh: "按住蓄力，到绿色区域松手", en: "Hold, then release in the green zone" }),
  power: messages.power,
};

function rollTip(shot) {
  if (shot.power < rules.SWEET_SPOT - rules.SWEET_WIDTH) {
    return say({ zh: "低于绿区，球向左弯。", en: "Below green: the ball hooked left." });
  }
  if (shot.power > rules.SWEET_SPOT + rules.SWEET_WIDTH) {
    return say({ zh: "高于绿区，球向右弯。", en: "Above green: the ball hooked right." });
  }
  if (shot.pinIds.length === rules.pins.length) {
    return say({ zh: "方向居中，绿区松手！", en: "Centered aim, green-zone release!" });
  }
  return say({ zh: "松手时机不错，下球瞄准中间。", en: "Good release. Aim closer to center." });
}

function createHud() {
  function add(parent, tag, className, value) {
    const element = document.createElement(tag);
    element.className = className;
    if (value != null) element.textContent = value;
    parent.append(element);
    return element;
  }

  const help = add(page.hud, "button", "bowling-help", say({ zh: "帮助", en: "Help" }));
  help.type = "button";
  help.addEventListener("click", () => {
    guide = !guide;
    page.view.focus({ preventScroll: true });
  });
  const board = add(page.hud, "div", "bowling-board");
  function stat(label) {
    const cell = add(board, "div", "bowling-stat");
    add(cell, "span", "bowling-label", label);
    return add(cell, "strong", "");
  }
  const score = stat(say({ zh: "总倒瓶数", en: "Pins" }));
  const balls = stat(say({ zh: "球数", en: "Balls" }));
  const timer = stat(say({ zh: "时间", en: "Time" }));
  const scoreboard = add(page.hud, "div", "bowling-scoreboard");
  scoreboard.setAttribute("role", "status");
  const frame = add(scoreboard, "span", "bowling-frame");
  const tip = add(scoreboard, "span", "bowling-tip");
  const prompt = add(page.hud, "div", "bowling-prompt");
  const step = add(prompt, "span", "bowling-step");
  const status = add(prompt, "p", "bowling-status");
  status.setAttribute("role", "status");
  const hand = add(page.hud, "span", "bowling-hand");
  hand.setAttribute("aria-hidden", "true");
  hand.innerHTML = '<svg viewBox="0 0 36 36" fill="none"><path d="M12 16V7a2.5 2.5 0 1 1 5 0v10-2a2.4 2.4 0 0 1 4.8 0v2a2.4 2.4 0 0 1 4.8 0v2a2.4 2.4 0 0 1 4.8 0v4.5c0 5-3.5 9-8.5 9h-2.7a8 8 0 0 1-6-2.8l-6-7.2a2.6 2.6 0 0 1 3.8-3.5l2 2.1" fill="#fff5df" stroke="#512e22" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 6 4 4m16 2 3-3M6 11H2" stroke="#512e22" stroke-width="2" stroke-linecap="round"/></svg>';
  const meter = add(page.hud, "div", "bowling-meter");
  add(meter, "span", "bowling-meter-label", say({ zh: "力度", en: "Power" }));
  const track = add(meter, "div", "bowling-track");
  track.setAttribute("aria-hidden", "true");
  const zone = add(track, "div", "bowling-zone");
  zone.style.left = `${(rules.SWEET_SPOT - rules.SWEET_WIDTH) * 100}%`;
  zone.style.width = `${rules.SWEET_WIDTH * 200}%`;
  const needle = add(track, "div", "bowling-needle");
  const keys = add(prompt, "span", "bowling-keys");
  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  return (now, anchor) => {
    const { phase, results, deadline } = round;
    board.hidden = scoreboard.hidden = prompt.hidden = help.hidden = phase === "title" || phase === "done";
    if (board.hidden) {
      hand.hidden = meter.hidden = true;
      return;
    }
    const practice = deadline === Infinity;
    const left = practice ? rules.ROUND_SECONDS : Math.max(0, Math.ceil(deadline - now));
    const rollNumber = phase === "impact" ? results.length : results.length + 1;
    setText(score, String(round.score));
    setText(balls, `${rollNumber}/${rules.BALL_LIMIT}`);
    setText(timer, say({ zh: `${left} 秒`, en: `${left}s` }));
    timer.classList.toggle("bowling-urgent", left <= 10);
    const count = lastShot?.pinIds.length;
    const strike = count === rules.pins.length;
    setText(frame, strike ? say({ zh: "全中！ · 10 瓶", en: "Strike! · 10 pins" })
      : lastShot ? say({ zh: `第 ${results.length} 球 · 倒 ${count} 瓶`, en: `Ball ${results.length} · ${count} ${count === 1 ? "pin" : "pins"} down` })
        : phase === "roll" ? messages.roll
          : practice ? say({ zh: "第一球 · 练习", en: "Ball 1 · Practice" })
            : say({ zh: `第 ${rollNumber} 球`, en: `Ball ${rollNumber}` }));
    setText(tip, lastShot ? rollTip(lastShot)
      : practice ? say({ zh: "出球后开始计时", en: "Timer starts on release" })
        : say({ zh: "瞄准球道中间", en: "Aim down the middle" }));
    scoreboard.classList.toggle("bowling-strike", strike);
    const instruction = guide && guideMessages[phase];
    step.hidden = !instruction;
    if (instruction) setText(step, phase === "aim"
      ? say({ zh: "1 / 2 · 瞄准", en: "1 / 2 · Aim" })
      : say({ zh: "2 / 2 · 蓄力", en: "2 / 2 · Power" }));
    setText(status, instruction || messages[phase]);
    keys.hidden = !instruction;
    if (instruction) setText(keys, phase === "aim"
      ? say({ zh: "触屏 / 鼠标 / 空格键 / 回车键", en: "Touch / mouse / Space / Enter" })
      : say({ zh: "再次按住同一按键", en: "Use the same button again" }));
    if (help.getAttribute("aria-pressed") !== String(guide)) help.setAttribute("aria-pressed", String(guide));
    hand.hidden = !instruction || phase !== "aim" || !anchor;
    if (!hand.hidden) {
      hand.style.left = `${anchor.x}%`;
      hand.style.top = `${anchor.y}%`;
      hand.classList.toggle("bowling-hand--tap", anchor.centered);
    }
    meter.hidden = phase !== "ready" && phase !== "power";
    if (!meter.hidden) {
      const power = phase === "power" ? rules.powerAt(now - round.chargeAt) : 0;
      needle.style.left = `${power * 100}%`;
      track.classList.toggle("bowling-sweet", Math.abs(power - rules.SWEET_SPOT) <= rules.SWEET_WIDTH);
    }
  };
}

function start() {
  const stage = createStage3D(page.view, { background: 0xb0977c, shadows: false });
  if (!stage) return;
  const show = createBowlingScene(stage);
  const showHud = createHud();
  listen();

  function draw(elapsed) {
    if (bare) return;
    const now = clock.time;
    commit(rules.atTime(round, now));
    const anchor = show(round, now, elapsed, { reduced: motion.matches, guide });
    showHud(now, anchor);
  }
  everyFrame(clock, draw, page.root, cancelInput);

  if (isLocal || new URLSearchParams(location.search).has("test")) {
    window.gameTest = {
      snapshot: () => ({ ...structuredClone(round), time: clock.time, resultOpen: page.resultOpen }),
      advance(seconds) {
        clock.advance(seconds);
        draw(0);
      },
      aim: () => press(clock.time),
      charge: () => press(clock.time),
      throw: () => release(clock.time),
      cover() {
        bare = true;
        clock.takeOver();
        page.root.classList.add("game--bare", "bowling-cover");
        show({ phase: "title", aim: 0 }, clock.time, 0, { bare: true });
      },
    };
  }
}
