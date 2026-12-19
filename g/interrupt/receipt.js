import { say } from "../../kit/l10n.js";
import { findGame } from "../../catalog.js";

const name = say(findGame("interrupt").name);
const none = say({ zh: "无", en: "None" });
const labels = [
  say({ zh: "打断", en: "Cuts" }), say({ zh: "漏句", en: "Misses" }),
  say({ zh: "卡点最少余字", en: "Closest ×2" }),
];

function rank({ score, hits }) {
  if (score >= 500) return say({ zh: "准点下班传说", en: "Clock-Out Legend" });
  if (score >= 300) return say({ zh: "话头终结者", en: "Chief Interrupter" });
  if (score >= 100) return say({ zh: "散会小能手", en: "Meeting Closer" });
  return hits ? say({ zh: "打断实习生", en: "Rookie Interrupter" }) : say({ zh: "全勤听众", en: "Perfect Listener" });
}

function details(round) {
  const { day, hits, missed, closest, score, quotes } = round;
  const mode = day ? say({ zh: "每日同局", en: "Daily" }) + " · " + day + " UTC"
    : say({ zh: "普通随机", en: "Random" });
  const left = (n) => say({ zh: `余 ${n} 字`, en: `${n} left` });
  return {
    mode, rank: rank(round), total: say({ zh: `${score} 分`, en: `${score} pts` }),
    stats: [hits, missed, closest === null ? none : left(closest)],
    lines: quotes.map(q => [q.fragment + "—", left(q.left)]),
    empty: say({ zh: "没截到半句话", en: "No unfinished quotes" }),
  };
}

export function showReceipt(page, round) {
  const data = details(round);
  page.showResult({
    headline: data.total,
    caption: data.rank,
    shareText: [name, data.mode, data.total, data.rank].join(" · "),
  });
  const result = page.root.querySelector(".game__result");
  result.querySelector(".receipt")?.remove();
  const ticket = document.createElement("div");
  ticket.className = "receipt";
  ticket.innerHTML = `
    <p>${data.mode}</p>
    <dl>${labels.map((label, i) => `<div><dt>${label}</dt><dd>${data.stats[i]}</dd></div>`).join("")}</dl>
    <ul>${data.lines.map(([phrase, left]) => `<li><span>${phrase}</span><small>${left}</small></li>`).join("")}</ul>`;
  if (!data.lines.length) ticket.querySelector("ul").textContent = data.empty;
  result.querySelector(".game__card").before(ticket);
}

// A local image plus a real download link. Long-press works in mobile browsers
// that choose to open a PNG instead of honoring the download attribute.
export function saveCard(round) {
  const data = details(round);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1280;
  const ctx = canvas.getContext("2d");
  const ink = "#181731", cream = "#fff6db", gold = "#ffcb4d", mint = "#67e4b6";
  function box(color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function text(value, x, y, size, limit, color = ink, align = "center") {
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    do {
      ctx.font = `900 ${size--}px system-ui, "PingFang SC", sans-serif`;
    } while (ctx.measureText(value).width > limit && size > 20);
    ctx.fillText(value, x, y);
  }
  box(ink, 0, 0, 1080, 1280);
  for (let x = 20; x < 1080; x += 60) {
    box(gold, x, 24, 32, 10);
    box(gold, x, 1244, 32, 10);
  }
  text(name, 540, 125, 82, 970, cream);
  text(data.mode, 540, 225, 42, 950, mint);
  text(data.total, 540, 395, 186, 960, gold);
  text(data.rank, 540, 555, 72, 960, cream);
  box(cream, 48, 650, 984, 550);
  data.stats.forEach((value, i) => {
    text(labels[i], 212 + i * 328, 720, 36, 295);
    text(value, 212 + i * 328, 798, 60, 295);
  });
  for (let x = 90; x < 980; x += 36) box("#afa69b", x, 875, 19, 4);
  if (!data.lines.length) text(data.empty, 540, 1030, 46, 865);
  data.lines.forEach(([phrase, left], i) => {
    text(phrase, 94, 955 + i * 93, 54, 715, ink, "left");
    text(left, 985, 955 + i * 93, 37, 156, "#684239", "right");
  });

  const dialog = document.createElement("dialog");
  dialog.className = "png";
  dialog.innerHTML = `
    <img alt="${name} · ${data.total}">
    <p>${say({ zh: "长按图片保存，或下载到本机", en: "Hold the image to save, or download it." })}</p>
    <form method="dialog">
      <a download="interrupt-${round.day || "random"}-${round.score}.png">${say({ zh: "下载 PNG", en: "Download PNG" })}</a>
      <button>${say({ zh: "关闭", en: "Close" })}</button>
    </form>`;
  dialog.querySelector("img").src = dialog.querySelector("a").href = canvas.toDataURL("image/png");
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
