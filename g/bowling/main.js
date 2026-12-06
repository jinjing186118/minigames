import { openGamePage, gameIsVisible } from "../../kit/gamepage.js";
import { createClock, everyFrame } from "../../kit/clock.js";
import { createStage3D } from "../../kit/stage3d.js";
import { say } from "../../kit/l10n.js";
import { noiseSource, ping, soundOut } from "../../kit/sound.js";
import { isLocal, record } from "../../kit/telemetry.js";
import * as rules from "./rules.js";
import { createBowlingScene } from "./scene.js";

const SLUG = "bowling";
const clock = createClock();
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let round = { phase: "title", aim: 0 };
let roundNumber = 0;
let held = null;
let bare = false;

const page = openGamePage(SLUG, { onPlay: beginRound, onRetry: beginRound });
if (page) start();

function beginRound() {
  held = null;
  round = rules.newRound(clock.time);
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
  if (next.results.length > previous.results.length) pinSound(next.results.at(-1));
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
  const next = rules.release(round, now);
  if (next.phase === "roll" && round.phase === "power") {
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
  const bowlKey = (event) => event.code === "Space" || event.code === "Enter";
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
  aim: say({ zh: "点击锁定方向", en: "Tap to lock your aim" }),
  ready: say({ zh: "按住开始蓄力", en: "Hold to build power" }),
  power: say({ zh: "到绿色区域时松手", en: "Release in the mint zone" }),
  roll: say({ zh: "球已出手", en: "Ball away" }),
};

function createHud() {
  function add(parent, tag, className, value) {
    const element = document.createElement(tag);
    element.className = className;
    if (value != null) element.textContent = value;
    parent.append(element);
    return element;
  }

  const board = add(page.hud, "div", "bowling-board");
  function stat(label) {
    const cell = add(board, "div", "bowling-stat");
    add(cell, "span", "bowling-label", label);
    return add(cell, "strong", "");
  }
  const score = stat(say({ zh: "总倒瓶数", en: "Pins" }));
  const balls = stat(say({ zh: "球数", en: "Balls" }));
  const timer = stat(say({ zh: "剩余时间", en: "Time left" }));
  const dock = add(page.hud, "div", "bowling-dock");
  const status = add(dock, "p", "bowling-status");
  status.setAttribute("role", "status");
  const meter = add(dock, "div", "bowling-meter");
  meter.setAttribute("aria-hidden", "true");
  const zone = add(meter, "div", "bowling-zone");
  zone.style.left = `${(rules.SWEET_SPOT - rules.SWEET_WIDTH) * 100}%`;
  zone.style.width = `${rules.SWEET_WIDTH * 200}%`;
  const needle = add(meter, "div", "bowling-needle");
  const keys = add(dock, "p", "bowling-keys", say({ zh: "触屏 · 鼠标 · 空格键 / 回车键", en: "Touch · mouse · Space / Enter" }));
  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  return (now) => {
    const { phase, results, deadline, shot } = round;
    board.hidden = dock.hidden = phase === "title" || phase === "done";
    if (board.hidden) return;
    const left = Math.max(0, Math.ceil(deadline - now));
    const rollNumber = phase === "impact" ? results.length : results.length + 1;
    setText(score, String(round.score));
    setText(balls, `${rollNumber}/${rules.BALL_LIMIT}`);
    setText(timer, say({ zh: `${left} 秒`, en: `${left}s` }));
    timer.classList.toggle("bowling-urgent", left <= 10);
    const count = results.at(-1);
    const strike = phase === "impact" && count === rules.pins.length;
    const text = phase !== "impact" ? messages[phase] : strike
      ? say({ zh: "全中！", en: "Strike!" })
      : shot.gutter ? say({ zh: "沟球", en: "Gutter ball" })
        : say({ zh: `倒了 ${count} 瓶`, en: `${count} ${count === 1 ? "pin" : "pins"} down` });
    setText(status, text);
    dock.classList.toggle("bowling-strike", strike);
    meter.hidden = phase !== "power";
    keys.hidden = phase === "power";
    if (!meter.hidden) needle.style.left = `${100 * rules.powerAt(now - round.chargeAt)}%`;
  };
}

function start() {
  const stage = createStage3D(page.view, { background: 0x102b34, shadows: false });
  if (!stage) return;
  const show = createBowlingScene(stage);
  const showHud = createHud();
  listen();

  function draw(elapsed) {
    if (bare) return;
    const now = clock.time;
    commit(rules.atTime(round, now));
    showHud(now);
    show(round, now, elapsed, { reduced: motion.matches });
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
