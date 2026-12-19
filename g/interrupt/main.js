import { createClock, everyFrame } from "../../kit/clock.js";
import { enableSound, isSoundMuted, setSoundMuted, syncSoundMuted, ping, soundOut, noiseSource } from "../../kit/sound.js";
import { openGamePage } from "../../kit/gamepage.js";
import { say, lang } from "../../kit/l10n.js";
import { record, isLocal } from "../../kit/telemetry.js";
import { DURATION, limitAt, newRound, update, pause, resume, press, readLine, fragmentOf } from "./rules.js";
import { makeScene } from "./scene.js";
import { showReceipt, saveCard } from "./receipt.js";

const SLUG = "interrupt";
const copy = {
  ready: say({ zh: "准备打断", en: "Get ready" }),
  back: say({ zh: "回来啦，继续", en: "Ready to resume" }),
  boss: say({ zh: "老板", en: "Boss" }),
  early: say({ zh: "还没开口呢", en: "Too soon!" }),
  slap: say({ zh: "啪", en: "Pop" }),
  perfect: say({ zh: "啪！", en: "Zap!" }),
  missed: say({ zh: "说完了　−15 分", en: "Finished!  −15" }),
  now: say({ zh: "现在拍！双倍", en: "Tap now! ×2" }),
  bonus: say({ zh: "末段 ×2", en: "Stripes ×2" }),
  first: say({ zh: "点这行，条纹区双倍", en: "Tap this row · stripes ×2" }),
  keyboard: say({ zh: "点整行或按 1 / 2 / 3", en: "Click a row or press 1 / 2 / 3" }),
  touch: say({ zh: "点整行打断 · 条纹区双倍", en: "Tap a row · stripes ×2" }),
  desk: (n) => say({ zh: `打断第 ${n} 行`, en: `Cut off row ${n}` }),
  stage: (n) => say({ zh: `最多 ${n} 人`, en: `Up to ${n}` }),
  gain: ({ bonus, points, left }) => say({
    zh: `${bonus ? "卡点！" : ""}+${points} 分　余 ${left} 字`,
    en: `${bonus ? "×2  " : ""}+${points}  ·  ${left} left`,
  }),
};

const $ = (id) => document.getElementById(id);
function write(element, text) {
  if (element.textContent !== String(text)) element.textContent = text;
}

start();

function start() {
  const page = openGamePage(SLUG, { onPlay: () => begin(false), onRetry: () => begin(true) });
  if (!page) return;
  const { root, view, hud } = page;
  // Keep the labeled switch in the preferences row, clear of the streak counter.
  root.querySelector(".game__sound").remove();
  const clock = createClock();
  const fingers = matchMedia("(pointer: coarse)");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let round = null;
  let count = 0;
  let nextNote = 0;
  let lastMiss = 0;
  let returning = false;
  let daily = false;
  let visible = true;
  const settings = {};
  const title = root.querySelector(".game__title");
  const play = root.querySelector(".game__play");
  const card = root.querySelector(".game__card");
  const result = root.querySelector(".game__result");
  const logo = title.querySelector(".game__name");
  const pitch = title.querySelector(".game__pitch");
  const panel = document.createElement("div");
  panel.id = "intro";
  panel.innerHTML = `
    <p class="deal"><i class="stripe"></i> ${say({ zh: "末段双倍分　说完扣 15 分", en: "Stripes double points · Miss −15" })}</p>
    <div id="modes">
      <button id="random" aria-pressed="true">${say({ zh: "普通随机", en: "Random" })}</button>
      <button id="daily" aria-pressed="false">${say({ zh: "每日同局", en: "Daily" })}</button>
    </div>`;
  panel.prepend(pitch);
  panel.append(play);
  title.append(panel);
  logo.innerHTML = say({ zh: "别让他<em>说完</em><b>！</b>", en: "Cut the <em>Boss Off</em><b>!</b>" });
  play.textContent = say({ zh: "开始挑战 · 45 秒", en: "Play · 45 sec" });

  // A touch released over the newly revealed result can synthesize a click
  // there even if pointerup still went to the old row. Require the same control
  // on press and click. Keyboard and assistive clicks have detail zero.
  let pressedControl = null;
  let startTime = 0;
  root.addEventListener("pointerdown", (event) => {
    pressedControl = event.isPrimary ? event.target.closest("button, a") : null;
  }, true);
  root.addEventListener("pointercancel", () => { pressedControl = null; }, true);
  root.addEventListener("click", (event) => {
    const control = event.target.closest("button, a");
    if (event.detail && control && control !== pressedControl) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    pressedControl = null;
    startTime = clock.timeOf(event);
  }, true);

  // The shared frame makes the whole title clickable. Only Play starts here.
  title.addEventListener("click", (event) => {
    if (!event.target.closest("button, a")) event.stopPropagation();
  }, true);
  $("modes").addEventListener("click", (event) => {
    event.stopPropagation();
    if (!event.target.matches("button")) return;
    daily = event.target.id === "daily";
    $("daily").setAttribute("aria-pressed", daily);
    $("random").setAttribute("aria-pressed", !daily);
  });

  hud.innerHTML = `
    <div id="hud">
      <div>${say({ zh: "剩余", en: "Time" })} <strong id="time">45</strong></div>
      <div>${say({ zh: "得分", en: "Score" })} <strong id="score">0</strong></div>
      <div>${say({ zh: "连击", en: "Streak" })} <strong id="combo">0</strong></div>
    </div>
    <div id="hint"><span id="stage"></span><span id="guide"></span></div>`;
  const prefs = document.createElement("div");
  prefs.id = "prefs";
  prefs.innerHTML = `
    <button id="mute">${say({ zh: "静音", en: "Mute" })}</button>
    <button id="soft">${say({ zh: "减弱震动", en: "Less buzz" })}</button>
    <button id="reduce">${say({ zh: "减弱动态", en: "Less motion" })}</button>`;
  root.append(prefs);
  view.id = "office";
  view.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div id="rows" hidden></div>
    <div id="count" role="status" hidden><span></span><b></b></div>`;
  const draw = makeScene(view);
  if (!draw) view.classList.add("no-gl");
  const rows = [1, 2, 3].map((number) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "desk";
    button.setAttribute("aria-label", copy.desk(number));
    button.innerHTML = `
      <span class="number">${number}</span>
      <span class="fallback" hidden>${copy.boss}</span>
      <span class="speech" hidden>
        <span class="words"><span></span><span aria-hidden="true"></span></span>
        <span class="meter"><i></i><b class="stripe"></b><span class="needle"></span></span>
        <span class="cue"></span>
      </span>
      <span class="pop"></span>`;
    $("rows").append(button);
    const part = (name) => button.querySelector("." + name);
    return {
      button, speech: part("speech"), words: part("words span"), rest: part("words span + span"),
      cue: part("cue"), pop: part("pop"), needle: part("needle"), fill: part("meter i"), fallback: part("fallback"),
    };
  });
  const extra = document.createElement("div");
  extra.className = "extras";
  extra.innerHTML = `
    <button id="save">${say({ zh: "保存成绩卡 PNG", en: "Save card (PNG)" })}</button>
    <button id="change">${say({ zh: "换模式", en: "Change mode" })}</button>`;
  card.querySelector(".game__actions").after(extra);
  $("save").addEventListener("click", () => saveCard(round));
  $("change").addEventListener("click", () => {
    result.hidden = true;
    title.hidden = false;
    round = null;
    paint(true);
    $(daily ? "daily" : "random").focus({ preventScroll: true });
  });
  // The frame blocks pointers for 500 ms. Mirror that state for tab and keyboard activation.
  let unlockedAt = 0;
  new MutationObserver(() => {
    card.inert = card.classList.contains("game__card--settling");
    if (!card.inert) unlockedAt = new Event("change").timeStamp;
  }).observe(card, { attributes: true, attributeFilter: ["class"] });
  // A queued tap can reach an unlocked button even though it began during settling.
  // Cancel only that touch's click at lift, leaving scrolling and keyboard input alone.
  const earlyTouches = new Set();
  card.addEventListener("touchstart", (event) => {
    if (!event.isTrusted || event.timeStamp >= unlockedAt) return;
    for (const touch of event.changedTouches) earlyTouches.add(touch.identifier);
  }, { passive: true });
  function finishTouch(event) {
    for (const touch of event.changedTouches) {
      if (earlyTouches.delete(touch.identifier) && event.cancelable) event.preventDefault();
    }
  }
  card.addEventListener("touchend", finishTouch, { passive: false });
  card.addEventListener("touchcancel", finishTouch);

  function setOption(key, value) {
    settings[key] = value;
    $(key).setAttribute("aria-pressed", String(value));
    if (key === "reduce") root.classList.toggle("reduced", value);
  }

  syncSoundMuted(undefined, "interrupt.mute");
  setOption("mute", isSoundMuted());
  function syncMute(event) {
    if (syncSoundMuted(event)) setOption("mute", isSoundMuted());
  }
  addEventListener("storage", syncMute);
  addEventListener("pageshow", (event) => {
    if (event.persisted) syncMute();
  });
  $("mute").addEventListener("click", () => {
    setSoundMuted(!isSoundMuted());
    setOption("mute", isSoundMuted());
    if (!settings.mute && enableSound()) ping(640, { level: 0.06 });
  });

  for (const key of ["soft", "reduce"]) {
    const name = "interrupt." + key;
    let saved;
    try { saved = localStorage.getItem(name); } catch {}
    setOption(key, saved == null ? key === "reduce" && motion.matches : saved === "true");
    $(key).addEventListener("click", () => {
      setOption(key, !settings[key]);
      try { localStorage.setItem(name, String(settings[key])); } catch {}
      paint(true);
    });
  }
  motion.addEventListener("change", () => {
    setOption("reduce", motion.matches);
    paint(true);
  });

  function impact(hit) {
    if (!settings.soft) navigator.vibrate?.(hit.bonus ? 24 : 10);
    if (settings.mute || !soundOut()) return;
    const { context, bus } = soundOut();
    const noise = noiseSource();
    const gain = context.createGain();
    gain.gain.value = 0.18;
    gain.gain.setTargetAtTime(0, context.currentTime, 0.011);
    noise.connect(gain).connect(bus);
    noise.start();
    noise.stop(context.currentTime + 0.065);
    ping(139, { wave: "triangle", length: 0.115 });
    if (hit.bonus) {
      ping(780, { length: 0.16, level: 0.09 });
      ping(1170, { delay: 0.058, length: 0.24, level: 0.085 });
    }
  }

  function voices() {
    if (settings.mute || !soundOut()) {
      lastMiss = round.missed;
      return;
    }
    const t = round.time;
    if (round.missed > lastMiss) {
      lastMiss = round.missed;
      ping(211, { level: 0.065, length: 0.19 });
      ping(145, { level: 0.05, length: 0.22, delay: 0.085 });
    }
    // Give the nearest deadline the one available voice.
    if (t < nextNote) return;
    let first = null;
    for (const { line } of round.desks) {
      if (line && (!first || line.start + line.duration < first.start + first.duration)) first = line;
    }
    if (!first) return;
    const { p, bonus } = readLine(first, t);
    ping(218 + 640 * p ** 3, { wave: "triangle", level: bonus ? 0.085 : 0.043, length: 0.105 });
    nextNote = t + (bonus ? 0.081 : 0.22 - 0.12 * p);
  }

  function paintDesk(row, desk) {
    const { last, line } = desk;
    const age = last ? round.time - last.at : Infinity;
    const hit = age < (last?.bonus ? 0.4 : last?.late ? 0.5 : 0.36);
    let mode = "idle", words = "", rest = "", cue = "", pop = "";
    if (line) {
      const { shown, p, bonus } = readLine(line, round.time);
      mode = bonus ? "bonus" : "talk";
      words = fragmentOf(line, shown);
      rest = line.text.slice(words.length);
      cue = bonus ? copy.now : line.id === 1 ? copy.first : copy.bonus;
      row.fill.style.transform = `scaleX(${p})`;
      row.needle.style.transform = `translateX(${p * 100}%)`;
    } else if (hit) {
      mode = last.late ? "miss" : last.bonus ? "perfect" : "hit";
      words = last.late ? last.text : last.shown ? last.fragment + "—" : copy.early;
      cue = last.late ? copy.missed : copy.gain(last);
      if (!last.late) pop = last.bonus ? copy.perfect : copy.slap;
    }
    if (row.button.dataset.mode !== mode) {
      row.button.dataset.mode = mode;
      row.speech.hidden = mode === "idle";
      row.fallback.hidden = !!draw || !line;
    }
    write(row.words, words);
    write(row.rest, rest);
    write(row.cue, cue);
    write(row.pop, pop);
  }

  function finish() {
    card.inert = true;
    showReceipt(page, round);
    record("result", { game: SLUG, mode: daily ? "daily" : "random", score: round.score });
    if (!settings.mute) ping(523, { length: 0.38 });
    result.tabIndex = -1;
    result.focus({ preventScroll: true });
  }

  function paint(immediate = false) {
    const phase = round?.phase ?? "title";
    if (document.hidden || phase === "hidden") return;
    if (root.dataset.phase !== phase) {
      root.dataset.phase = phase;
      $("count").hidden = phase !== "countdown";
      $("rows").hidden = hud.hidden = phase === "title" || phase === "done";
      $("rows").inert = phase !== "playing";
      if (phase === "done") finish();
      immediate = true;
    }
    if (phase === "done" || !visible) return;
    if (phase === "countdown") {
      const value = Math.min(3, Math.ceil(round.resumeAt - clock.time));
      if (value !== count) {
        count = value;
        $("count").firstElementChild.textContent = returning ? copy.back : copy.ready;
        $("count").lastElementChild.textContent = count;
        if (!settings.mute) ping(370, { level: 0.06, length: 0.12 });
      }
    }
    if (round) {
      const remaining = Math.ceil(DURATION - round.time);
      write($("time"), remaining);
      $("time").classList.toggle("urgent", remaining <= 5);
      write($("score"), round.score);
      write($("combo"), round.combo);
      write($("stage"), copy.stage(limitAt(round.time)));
      write($("guide"), fingers.matches ? copy.touch : copy.keyboard);
      rows.forEach((row, i) => paintDesk(row, round.desks[i]));
      if (phase === "playing") voices();
    }
    draw?.(round, clock.time, settings.reduce, immediate);
  }

  function begin(retry) {
    if (document.hidden || (round && round.phase !== "done")) return;
    if (!settings.mute) enableSound();
    nextNote = lastMiss = count = 0;
    returning = false;
    const day = daily ? new Date().toISOString().slice(0, 10) : null;
    round = newRound(startTime, { day, language: lang });
    record(retry ? "replay" : "play", { game: SLUG, mode: daily ? "daily" : "random" });
    root.tabIndex = -1;
    root.focus({ preventScroll: true });
    paint(true);
  }

  function strike(index, event) {
    if (document.hidden || round?.phase !== "playing") return;
    const hit = press(round, index, clock.timeOf(event));
    if (hit) impact(hit);
    paint(!!hit);
  }

  rows.forEach(({ button }, i) => {
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary || event.ctrlKey) return;
      event.preventDefault();
      strike(i, event);
    });
    button.addEventListener("keydown", (event) => {
      if (event.code !== "Space" && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) strike(i, event);
    });
  });
  root.addEventListener("keydown", (event) => {
    if (event.code !== "Space" && event.key !== "Enter" && !/^[123]$/.test(event.key)) return;
    const box = event.target.getBoundingClientRect();
    if (!visible || box.bottom <= 0 || box.top >= innerHeight) {
      event.stopPropagation();
      event.target.blur();
      if (event.key === "Enter") event.preventDefault();
    } else if (event.repeat) {
      event.stopPropagation();
      event.preventDefault();
    }
  }, true);
  addEventListener("keydown", (event) => {
    if (!visible || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (round?.phase !== "playing" || !/^[123]$/.test(event.key)) return;
    if (event.target !== document.body && !root.contains(event.target)) return;
    event.preventDefault();
    strike(Number(event.key) - 1, event);
  });

  document.addEventListener("visibilitychange", () => {
    pressedControl = null;
    if (!round) return;
    if (document.hidden) {
      pause(round, clock.time);
      count = 0;
      returning = true;
    } else {
      resume(round, clock.time);
      paint(true);
    }
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) paint(true);
  }).observe(root);

  function tick() {
    if (document.hidden) return;
    if (round) update(round, clock.time);
    paint();
  }

  if (isLocal || new URLSearchParams(location.search).has("test")) {
    window.gameTest = {
      snapshot() {
        if (!round) return { phase: "title", daily, settings: { ...settings } };
        const { plan, ...state } = round;
        return structuredClone({
          ...state, settings, limit: limitAt(round.time),
          countdown: round.phase === "countdown" ? round.resumeAt - clock.time : 0,
          desks: round.desks.map((desk) => ({
            ...desk, progress: desk.line ? readLine(desk.line, round.time) : null,
          })),
        });
      },
      advance(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0 || document.hidden) return;
        clock.advance(seconds);
        tick();
      },
      cover() {
        const picture = draw?.cover();
        paint(true);
        return picture;
      },
    };
  }
  paint(true);
  everyFrame(clock, tick);
}
