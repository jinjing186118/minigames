// The frame every game page shares: title card, result card, way back to the list.
// A game supplies its own view and rules and calls showResult() when a round ends.
import { site } from "../site.config.js";
import { findGame } from "../catalog.js";
import { say, langSwitch } from "./l10n.js";
import { postLink, followLink } from "./share.js";
import { record } from "./telemetry.js";
import { enableSound, isSoundMuted, setSoundMuted, syncSoundMuted } from "./sound.js";

const SETTLE_MS = 500;

function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.append(content);
  return node;
}

// On the published site a game refuses to run inside someone else's page.
// Previews and local copies are served from another address and may be framed.
function embeddedElsewhere() {
  if (!site.origin || window.top === window.self) return false;
  if (location.origin !== new URL(site.origin).origin) return false;
  try {
    return window.top.location.origin !== location.origin;
  } catch {
    return true;
  }
}

export function openGamePage(slug, { onPlay, onRetry }) {
  const game = findGame(slug);
  const root = document.getElementById("game");

  if (embeddedElsewhere()) {
    const out = el("a", "game__elsewhere", say(game.name));
    out.href = location.href;
    out.target = "_blank";
    out.rel = "noopener";
    root.append(out);
    return null;
  }

  const view = el("div", "game__view");
  const hud = el("div", "game__hud");

  const home = el("a", "game__home", `‹ ${say(site.name)}`);
  home.href = "../../";
  const sound = el("button", "game__sound");
  sound.type = "button";
  function labelSound() {
    const muted = isSoundMuted();
    sound.textContent = muted ? "♪ ×" : "♪";
    sound.setAttribute("aria-label", muted
      ? say({ zh: "开启声音", en: "Turn sound on" })
      : say({ zh: "静音", en: "Mute sound" }));
    sound.setAttribute("aria-pressed", String(muted));
  }
  labelSound();
  function refreshSound(event) {
    // Games that replace this control handle their own preference updates.
    if (sound.isConnected && syncSoundMuted(event)) labelSound();
  }
  addEventListener("storage", refreshSound);
  addEventListener("pageshow", (event) => {
    if (event.persisted) refreshSound();
  });
  sound.addEventListener("click", () => {
    setSoundMuted(!isSoundMuted());
    if (!isSoundMuted()) enableSound();
    labelSound();
  });

  const details = document.querySelector(".sheet");
  if (details && !details.id) details.id = "game-details";
  const detailsLink = (className) => {
    const link = el("a", className, say({ zh: "游戏说明与更多游戏 ↓", en: "How to play & more games ↓" }));
    link.href = `#${details.id}`;
    return link;
  };

  // Title card
  const title = el("section", "game__title");
  const play = el("button", "game__play", say({ zh: "开始", en: "Play" }));
  play.type = "button";
  title.append(
    langSwitch(),
    el(
      "p",
      "game__number",
      say({
        zh: `第 ${game.season} 季 · 第 ${game.numberInSeason} 款`,
        en: `Season ${game.season} · No. ${game.numberInSeason}`,
      }),
    ),
    el("p", "game__name", say(game.name)),
    el("p", "game__pitch", say(game.pitch)),
    play,
  );
  if (details) title.append(detailsLink("game__details"));
  title.addEventListener("click", (event) => {
    if (event.target.closest("a")) return;
    title.hidden = true;
    root.classList.remove("game--finished");
    enableSound();
    onPlay();
  });

  // Result card
  const result = el("section", "game__result");
  result.hidden = true;
  const headline = el("p", "game__headline");
  const caption = el("p", "game__caption");
  const retry = el("button", "game__button", say({ zh: "再来一次", en: "Try again" }));
  retry.type = "button";
  const share = el("a", "game__button game__button--main", say({ zh: "分享到 X", en: "Share on X" }));
  const follow = el("a", "game__follow", say({ zh: `关注作者 @${site.xHandle}`, en: `Follow @${site.xHandle}` }));
  for (const link of [share, follow]) {
    link.target = "_blank";
    link.rel = "noopener";
  }
  follow.href = followLink();
  const actions = el("div", "game__actions");
  actions.append(retry, share);
  const card = el("div", "game__card");
  card.append(actions, follow);
  if (details) card.append(detailsLink("game__details"));
  result.append(headline, caption, card);

  retry.addEventListener("click", () => {
    result.hidden = true;
    root.classList.remove("game--finished");
    onRetry();
  });
  share.addEventListener("click", () => record("share", { game: slug }));
  follow.addEventListener("click", () => record("follow", { game: slug }));

  root.addEventListener("contextmenu", (event) => event.preventDefault());
  root.append(view, hud, home, sound, title, result);

  return {
    root,
    view,
    hud,
    get resultOpen() {
      return !result.hidden;
    },
    showResult({ headline: big, caption: small, shareText }) {
      headline.textContent = big;
      caption.textContent = small;
      share.href = postLink(slug, shareText);
      result.hidden = false;
      root.classList.add("game--finished");
      // A tap that was meant for the game must not land on a button that has just appeared.
      card.classList.add("game__card--settling");
      setTimeout(() => card.classList.remove("game__card--settling"), SETTLE_MS);
    },
    retry() {
      retry.click();
    },
  };
}

export function gameIsVisible(root) {
  const rect = root.getBoundingClientRect();
  const visible = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
  return visible >= Math.min(rect.height, innerHeight) * 0.6;
}
