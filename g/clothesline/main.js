import { createClock } from "../../kit/clock.js";
import { openGamePage } from "../../kit/gamepage.js";
import { say } from "../../kit/l10n.js";
import { enableSound, ping, soundOut } from "../../kit/sound.js";
import { isLocal, record } from "../../kit/telemetry.js";
import { TYPES, SETTLE, TIME, advance, finish, gaps, hang, points, score, start } from "./rules.js";
import { cover, geometry, paint, resize, targetAt, thumbnail } from "./scene.js";

const SLUG = "clothesline";
const names = { socks: "Socks", shirt: "T-shirt", towel: "Towel", jeans: "Jeans", sheet: "Sheet", quilt: "Wet quilt" };
const label = type => say({ zh: TYPES[type].name, en: names[type] });
const reasons = {
  finish: say({ zh: "收工啦", en: "All done" }),
  full: say({ zh: "挂满啦", en: "Line full" }),
  timeout: say({ zh: "时间到", en: "Time’s up" }),
  mud: say({ zh: "碰泥了", en: "In the mud" }),
};

const page = openGamePage(SLUG, { onPlay: begin, onRetry: begin });
const clock = createClock();
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const get = selector => page.root.querySelector(selector);
let basket, sound, size, syncLocalSound;
let round = null;
let number = 0;
let origin = 0;
let drag = null;
let demo = false;
let pressed = null;

if (page) setup();

// Older page frames have no sound control. Leave the shared control and
// its gain entirely to the frame when it is available.
function localSound() {
  const key = "deskbreak.sound.muted";
  const button = document.createElement("button");
  button.className = "game__sound";
  button.type = "button";
  let muted = false;
  try { muted = localStorage.getItem(key) === "true"; } catch {}
  function sync() {
    button.textContent = muted ? "♪ ×" : "♪";
    button.setAttribute("aria-pressed", String(muted));
    button.setAttribute("aria-label", muted
      ? say({ zh: "开启声音", en: "Turn sound on" })
      : say({ zh: "静音", en: "Mute sound" }));
    const out = soundOut();
    if (out) out.bus.gain.value = muted ? 0 : 0.9;
  }
  button.addEventListener("click", () => {
    muted = !muted;
    if (!muted) enableSound();
    try { localStorage.setItem(key, String(muted)); } catch {}
    sync();
  });
  page.root.insertBefore(button, get(".game__title"));
  syncLocalSound = sync;
  sync();
  return button;
}

function setup() {
  const { root, view, hud } = page;
  root.tabIndex = -1;
  sound = get(".game__sound") || localSound();
  const details = document.querySelector(".sheet");
  if (details && !get(".game__details")) {
    details.id ||= "game-details";
    for (const parent of [get(".game__title"), get(".game__card")]) {
      const link = document.createElement("a");
      link.className = "game__details";
      link.href = "#" + details.id;
      link.textContent = say({ zh: "游戏说明与更多游戏 ↓", en: "How to play & more games ↓" });
      link.addEventListener("click", event => event.stopPropagation());
      parent.append(link);
    }
  }

  view.innerHTML = `<canvas id="yard" aria-hidden="true"></canvas><canvas id="line"></canvas>`;
  get("#line").setAttribute("aria-label", say({
    zh: "晾衣绳，夹位从左到右为一至七", en: "Clothesline with pegs 1 to 7 from left to right",
  }));
  hud.innerHTML = `
    <div class="meters" hidden>
      <div id="time">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="17" r="12" fill="#fff" stroke="#287e92" stroke-width="4"/>
          <path d="M16 10v7l5 2" fill="none" stroke="#e57238" stroke-linecap="round" stroke-width="3"/>
          <path d="M12 2h8M6 5 3 8M26 5l3 3" stroke="#287e92" stroke-width="3" stroke-linecap="round"/>
        </svg>
        <b>45</b>${say({ zh: "秒", en: "s" })}
      </div>
      <div id="score">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="m16 2 5 9 10 1-7 8 1 10-9-5-9 5 1-10-7-8 10-1Z" fill="#ffca41" stroke="#dc791b" stroke-linejoin="round" stroke-width="2"/>
        </svg>
        <b>0</b>${say({ zh: "分", en: "pts" })}
      </div>
    </div>
    <section id="work" hidden>
      <div id="next">${say({ zh: "下一件", en: "Next" })}<canvas aria-hidden="true"></canvas><strong></strong></div>
      <div id="basket" role="img"><strong></strong></div>
      <button id="finish" type="button" aria-keyshortcuts="Enter">${say({ zh: "收工", en: "Finish" })}</button>
      <p id="keys">${say({ zh: "按 1–7 选夹子　回车收工", en: "1–7 to hang · Enter to finish" })}</p>
    </section>
    <p id="status" aria-live="polite"></p>`;
  basket = get("#basket");
  sound.after(hud);
  size = resize(root);
  get(".game__result").setAttribute("aria-live", "polite");
  const card = get(".game__card");
  // The frame guards pointer clicks for 500 ms. Cover keyboard focus too,
  // ending at the same class change, even if the tab was hidden.
  let guardStart = 0, guardEnd = 0;
  const earlyTouches = new Set();
  new MutationObserver(() => {
    card.inert = card.classList.contains("game__card--settling");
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
  listen();
  draw();
  requestAnimationFrame(frame);
  if (isLocal || new URLSearchParams(location.search).has("test")) window.gameTest = testTools();
}

function audible() {
  return sound.getAttribute("aria-pressed") !== "true";
}

function play(cue) {
  if (!audible() || !soundOut()) return;
  if (cue === "clip") {
    ping(1300, { length: 0.045, level: 0.08, wave: "triangle" });
    ping(720, { length: 0.085, level: 0.11, delay: 0.025 });
  } else if (cue === "danger") {
    for (let i = 0; i < 5; i++) ping(320 + i * 34, { wave: "triangle", length: 0.09, delay: i * 0.042, level: 0.065 });
  } else if (cue === "mud") {
    for (const [i, hz] of [180, 112, 71].entries()) ping(hz, { length: 0.19, delay: i * 0.055, level: 0.18 });
  } else {
    for (const [i, hz] of [523, 659, 784].entries()) ping(hz, { delay: i * 0.09, length: 0.28, level: 0.09 });
  }
}

function timeOf(event) {
  return Math.max(0, clock.timeOf(event) - origin);
}

function draw() {
  paint(size, round, {
    drag, demo, reduced: motion.matches,
    sinceEnd: round ? Math.max(0, clock.time - origin - round.time) : 0,
  });
}

function clearDrag() {
  if (!drag) return;
  const { id } = drag;
  drag = null;
  if (basket.hasPointerCapture(id)) basket.releasePointerCapture(id);
}

function cancel() {
  pressed = null;
  clearDrag();
  demo = false;
  draw();
}

function changeSize() {
  if (size.w === page.root.clientWidth && size.h === page.root.clientHeight) return;
  size = resize(page.root);
  cancel();
}

function showQueue() {
  const [type, next] = round.queue;
  const visible = !!type;
  get("#work").hidden = !visible;
  get("#next").hidden = !next;
  if (!visible) return;
  const name = label(type);
  const { weight } = TYPES[type];
  get("#basket strong").textContent = name + " +" + weight * 10;
  basket.setAttribute("aria-label", say({ zh: `拖动${name}到空夹子上`, en: `Drag ${name} to a free peg` }));
  if (next) {
    get("#next strong").textContent = label(next);
    thumbnail(get("#next canvas"), next);
  }
}

function result() {
  const loss = round.reason === "mud";
  const gap = round.minimum === null ? "—"
    : round.minimum > 0 && round.minimum < 0.001 ? "<0.001" : Number(round.minimum.toFixed(3));
  const count = round.hung.length;
  const total = score(round);
  const possible = points(round);
  const reason = reasons[round.reason];
  const items = say({ zh: `${count} 件`, en: `${count} ${count === 1 ? "item" : "items"}` });
  const near = say({ zh: `最险离地 ${gap}`, en: `Closest gap ${gap}` });
  const missed = say({ zh: `本可得 ${possible} 分`, en: `Could have scored ${possible} pts` });
  pressed = null;
  get(".meters").hidden = true;
  page.root.classList.remove("playing");
  page.root.classList.toggle("loss", loss);
  page.showResult({
    headline: say({ zh: `${reason} · ${total} 分`, en: `${reason} · ${total} pts` }),
    caption: (loss ? missed + "\n" : "") + items + " · " + near,
    shareText: loss ? say({
      zh: `我在《晾衣绳》挂了 ${count} 件，一角碰泥，${possible} 分全没了！`,
      en: `I lost ${possible} points to one muddy hem in Clothesline! Can you keep ${items} clean?`,
    }) : say({
      zh: `我在《晾衣绳》挂了 ${count} 件，拿到 ${total} 分。你能挂得更重吗？`,
      en: `I hung ${items} for ${total} points in Clothesline. Can you beat that?`,
    }),
  });
  record("result", { game: SLUG, round: number, outcome: round.reason, score: total, items: count });
  play(loss ? "mud" : "finish");
}

function risky(r) {
  return r && gaps(r.hung, r.time).some(gap => gap < 10);
}

function update(next) {
  const last = round;
  round = next;
  if (round.phase !== "playing") clearDrag();
  if (drag) drag.target = targetAt(size, round, drag.x, drag.y);
  demo = demo && round.time < 1.8 && round.phase === "playing";
  const left = Math.ceil(TIME - (round.lockedAt ?? round.time));
  if (get("#time b").textContent !== String(left)) {
    get("#time b").textContent = left;
    get("#time").classList.toggle("urgent", left <= 5);
  }
  if (last?.queue !== next.queue) showQueue();
  if (last?.hung !== next.hung || last?.reason !== next.reason) get("#score b").textContent = score(next);
  if (last?.phase !== next.phase) {
    get("#status").textContent = next.phase === "settling"
      ? say({ zh: "等绳子回稳…", en: "Waiting for the line to settle…" }) : "";
    if (next.phase === "done") result();
  }
  if (next.phase !== "done" && risky(next) && !risky(last)) play("danger");
}

function begin() {
  clearDrag();
  pressed = null;
  number++;
  demo = number === 1;
  page.root.classList.add("playing");
  page.root.classList.remove("loss");
  page.root.focus({ preventScroll: true });
  get(".meters").hidden = false;
  syncLocalSound?.();
  record(number === 1 ? "play" : "replay", { game: SLUG, round: number });
  update(start(Math.random));
  draw();
}

function clip(slot, t) {
  const next = hang(round, slot, t);
  if (next.hung.length !== round.hung.length && next.reason !== "mud") play("clip");
  update(next);
  draw();
}

function stop(event) {
  update(finish(round, timeOf(event)));
  draw();
}

function visible(element) {
  const rect = element.getBoundingClientRect();
  // Keep partly visible controls usable. Game shortcuts still require the midpoint.
  if (element.matches("button, a")) {
    return Math.max(0, rect.top) < Math.min(innerHeight, rect.bottom)
      && Math.max(0, rect.left) < Math.min(innerWidth, rect.right);
  }
  const middle = rect.top + rect.height / 2;
  return middle > 0 && middle < innerHeight;
}

function listen() {
  const game = page.root;
  const control = target => target.closest("button, a, .game__title");

  game.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || drag || document.hidden) return;
    pressed = control(event.target);
    if (demo) {
      demo = false;
      draw();
    }
  }, true);
  game.addEventListener("pointercancel", () => { pressed = null; }, true);

  // Validate the gesture before the frame handles Play, Retry or a share.
  game.addEventListener("click", event => {
    const button = control(event.target);
    const blocked = drag || document.hidden || (event.detail && pressed !== button)
      || button?.closest(".game__card--settling");
    pressed = null;
    // Touch can focus the newly revealed button on release even when the
    // gesture began on the locked card. Never leave it armed for Enter.
    if (event.detail) button?.blur();
    if (blocked) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (button?.matches(".game__title, .game__play, button.game__button")) {
      origin = clock.timeOf(event);
    }
  }, true);

  get("#finish").addEventListener("click", event => {
    if (round.phase === "playing") stop(event);
  });
  basket.addEventListener("pointerdown", event => {
    if (document.hidden || drag || !event.isPrimary || event.button !== 0 || round?.phase !== "playing") return;
    update(advance(round, timeOf(event)));
    if (round.phase !== "playing") return draw();
    event.preventDefault();
    // Preventing the default pointer action leaves the last button focused.
    // Return keyboard control to the line as soon as a drag takes over.
    game.focus({ preventScroll: true });
    basket.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, target: null };
    move(event);
  });

  function move(event) {
    if (drag?.id !== event.pointerId) return;
    const rect = game.getBoundingClientRect();
    drag.x = event.clientX - rect.left;
    drag.y = event.clientY - rect.top;
    update(advance(round, timeOf(event)));
    draw();
  }

  basket.addEventListener("pointermove", move);
  basket.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    move(event);
    const slot = drag?.target;
    clearDrag();
    if (slot) clip(slot, timeOf(event));
    else draw();
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    basket.addEventListener(type, event => {
      if (event.pointerId === drag?.id) cancel();
    });
  }
  addEventListener("blur", cancel);
  document.addEventListener("visibilitychange", cancel);
  new ResizeObserver(changeSize).observe(game);
  motion.addEventListener("change", draw);

  addEventListener("scroll", () => {
    const active = document.activeElement;
    if (game.contains(active) && !visible(active)) active.blur();
  }, { passive: true });
  addEventListener("keydown", event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || document.hidden) return;
    if (event.target !== document.body && !game.contains(event.target)) return;
    const { key } = event;
    const activation = key === "Enter" || key === " ";
    const button = event.target.closest("button, a");
    if (button && !visible(button)) {
      button.blur();
      if (key === "Enter") event.preventDefault();
      return;
    }
    if (!button && !visible(game)) return;
    if (demo) {
      demo = false;
      draw();
    }
    if ((activation || key === "Tab") && (drag || get(".game__card--settling"))) return event.preventDefault();
    if (activation && event.repeat) return event.preventDefault();
    if (event.repeat || drag || round?.phase !== "playing" || !visible(game)) return;
    if (/^[1-7]$/.test(key)) {
      event.preventDefault();
      game.focus({ preventScroll: true });
      clip(Number(key), timeOf(event));
    } else if (key === "Enter" && !button) {
      event.preventDefault();
      stop(event);
    }
  });
}

function frame(stamp) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const elapsed = clock.frame(stamp);
  if (!round) return;
  const t = clock.time - origin;
  if (round.phase === "done") {
    // Include the frame that clears the last splash, even after a long frame.
    if (round.reason === "mud" && !motion.matches && t - elapsed - round.time < 0.65) draw();
    return;
  }
  const moving = round.time < (round.hung.at(-1)?.at ?? -SETTLE) + SETTLE;
  const redraw = moving || demo || (!motion.matches && risky(round));
  update(advance(round, t));
  if (redraw || round.phase === "done") draw();
}

function testTools() {
  return {
    cover,
    snapshot() {
      if (!round) return { phase: "title" };
      return {
        ...round, number, demo, audible: audible(), reduced: motion.matches,
        hung: round.hung.map(item => ({ ...item })), queue: round.queue.slice(0, 2),
        score: score(round), possible: points(round), gaps: gaps(round.hung, round.time),
        drag: drag && { ...drag }, geometry: geometry(size, round, drag?.target),
      };
    },
    advance(seconds) {
      if (!round || !Number.isFinite(seconds) || seconds < 0 || document.hidden) return;
      clock.advance(seconds);
      update(advance(round, clock.time - origin));
      draw();
    },
  };
}
