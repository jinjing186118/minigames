import { TYPES, HEIGHT, gaps, sag } from "./rules.js";

const TAU = Math.PI * 2;
const cream = "#fff9de";
const wood = "#74402b";

function path(c, d, fill, stroke, width = 1) {
  const p = typeof d === "string" ? new Path2D(d) : d;
  if (fill) {
    c.fillStyle = fill;
    c.fill(p);
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke(p);
  }
}

function oval(c, x, y, rx, ry, fill, tilt = 0) {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, tilt, 0, TAU);
  path(c, p, fill);
}

function box(c, x, y, w, h, fill, radius = 0, stroke, width) {
  const p = new Path2D();
  p.roundRect(x, y, w, h, radius);
  path(c, p, fill, stroke, width);
}

function gradient(c, y, bottom, ...colors) {
  const g = c.createLinearGradient(0, y, 0, bottom);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function local(c, x, y, scale, paint) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  paint();
  c.restore();
}

function flower(c, x, y, size, petals = cream) {
  for (let j = 0; j < 5; j++) {
    const a = TAU * j / 5;
    oval(c, x + Math.cos(a) * size, y + Math.sin(a) * size, size, size * 0.66, petals, a);
  }
  oval(c, x, y, size * 0.66, size * 0.66, "#ffb928");
}

function cloud(c, x, y, s) {
  local(c, x, y, s, () => {
    path(c, "M-84 0Q-83-17-55-15C-57-40-26-58-5-41C17-80 55-47 53-26Q83-29 86-3Q30 6-84 0", "#fffff1cb");
    oval(c, -53, 10, 40, 3, "#fffff1ad");
    oval(c, 18, 8, 11, 2, "#fffff183");
  });
}

function house(c, x, y, s) {
  local(c, x, y, s, () => {
    box(c, 32, -105, 16, 40, "#e89e69");
    box(c, 29, -108, 22, 7, "#c46951");
    box(c, -74, -65, 144, 65, "#ffedbb");
    box(c, -12, -65, 82, 65, "#f1bc82");
    path(c, "M-84-62L-44-102H38L80-62Z", "#cc6c4c");
    for (let i = -42; i <= 35; i += 9) path(c, `M${i}-98l37 34`, null, "#eb8b59", 4);
    path(c, "M-78-62L-43-99L-6-62Z", "#ffe4a7");
    path(c, "M-85-60L-43-104L-2-60H77", null, "#af5842", 6);
    for (const left of [-60, -30, 3, 39]) {
      box(c, left, -49, 17, 25, "#538c92", 4, cream, 3);
      box(c, left, -39, 17, 2, cream);
      box(c, left - 4, -24, 25, 5, "#ae5f42", 2);
      for (let i = 0; i < 3; i++) oval(c, left + i * 7, -26, 5, 4, "#718e3e");
    }
    oval(c, -43, -75, 6, 6, "#739e97");
  });
}

function tree(c, x, y, s) {
  local(c, x, y, s, () => {
    oval(c, 0, -63, 20, 63, "#5b9e70");
    oval(c, -5, -73, 14, 50, "#85bb69");
    path(c, "M0 0V-85M0-30l12-23M0-45l-12-16", null, "#49785a", 3);
  });
}

function post(c, x, y, bottom, u) {
  local(c, x, y, u, () => {
    const h = (bottom - y) / u;
    box(c, -10, -46, 20, h + 46, "#cd8243", 6, wood, 2);
    box(c, -8, -43, 12, h + 41, "#f3b664", 4);
    box(c, -6, -42, 3, h + 36, "#ffda87", 2);
    for (let i = 37; i < h; i += 85) {
      oval(c, 1, i, 4, 12, "#d38a40");
      oval(c, 1, i, 2, 7, "#b06a32");
    }
    box(c, -13, -48, 26, 9, "#ffe4a1", 4, wood, 2);
    for (let j = -1; j <= 1; j++) box(c, -13, j * 5 - 3, 26, 5, "#f5d8a5", 3, wood, 1.5);
  });
}

function yard(c, { w, h, top, mud, u, xs }, table = true) {
  box(c, 0, 0, w, h, gradient(c, 0, mud, "#71cdf4", "#beeff8", "#fff7ce"));
  cloud(c, w * 0.14, top * 0.74, u * 0.8);
  cloud(c, w * 0.86, top * 0.88, u * 1.1);
  cloud(c, w * 0.42, top * 1.68, u * 0.52);
  for (let i = 0; i < 3; i++) {
    local(c, w * 0.72 + (i - 1) * 25 * u, top * 0.63 + (i === 1 ? -10 : 0), (0.8 - i * 0.14) * u, () => {
      path(c, "M-12-4Q-3-4 0 2Q4-6 11-6", null, "#4d8392", 2.6);
    });
  }
  // Distant, lightly colored layers leave contrast for the clothes.
  for (let i = 0; i < 6; i++) {
    oval(c, w * i / 5, mud, w * 0.27, h * (0.19 + 0.06 * Math.cos(i * 4)), "#99d5b7");
  }
  oval(c, w * 0.6, mud, w * 0.64, h * 0.16, "#79bd97");
  const lawn = mud - 52 * u;
  for (const side of [0, 1]) {
    const x = side ? w - 22 * u : 22 * u;
    tree(c, x + (side ? -85 : 85) * u, lawn, u * 0.86);
    tree(c, x + (side ? -100 : 100) * u, lawn, u * 0.61);
    house(c, x, lawn, u * (side ? 0.82 : 1));
  }
  box(c, 0, lawn, w, mud - lawn, "#add671");
  for (let i = 0; i < w / (21 * u) + 2; i++) {
    oval(c, i * 21 * u, lawn, 25 * u, (18 + 8 * Math.sin(i * 2.7)) * u, "#84bf76");
  }
  for (let i = 0; i < w / (26 * u); i++) {
    local(c, i * 26 * u, mud, u, () => {
      path(c, "M0-18V-58L10-67L20-58V-18", "#f9e5ba");
      box(c, 16, -58, 4, 38, "#edce9c");
    });
  }
  box(c, 0, mud - 46 * u, w, 8 * u, "#fff0ca");
  box(c, 0, mud - 30 * u, w, 34 * u, "#c2de74");
  for (const x of [xs[0], xs[8]]) post(c, x, top, mud - 4 * u, u);
  for (let i = 0; i <= w / (12 * u); i++) {
    local(c, i * 12 * u, mud - 3 * u, u, () => {
      oval(c, 0, -5, 3, 10, "#85b345", -0.6);
      oval(c, 6, -6, 3, 11, "#679e46", 0.5);
      if (i % 5 === 2) flower(c, 4, -15 - 4 * Math.sin(i), 3, i % 2 ? cream : "#ffac62");
    });
  }

  box(c, 0, mud, w, h - mud, gradient(c, mud, h * 0.8, "#995539", "#b9744a", "#dea060"));
  box(c, 0, mud, w, 4 * u, "#673d2f");
  for (let i = 0; i <= w / (38 * u); i++) {
    const x = i * 38 * u;
    const y = mud + (13 + 5 * Math.sin(i * 3.5)) * u;
    oval(c, x, y, 13 * u, 3 * u, "#80482f");
    oval(c, x - 3, y - u, 6 * u, u, "#e19a63");
    oval(c, x + 11 * u, y + 14 * u, 3 * u, 2 * u, "#824b34");
  }

  if (!table) return;
  // Gingham tablecloth.
  const edge = h * 0.774;
  box(c, 0, edge, w, h - edge, "#fff0c9");
  const step = 32 * u;
  for (let x = 0; x < w; x += step) box(c, x, edge, step / 2, h - edge, "#f5875038");
  for (let y = edge; y < h; y += step) box(c, 0, y, w, step / 2, "#ed834638");
  box(c, 0, edge, w, 5 * u, "#fffcdf");
  for (let x = 0; x < w; x += 10 * u) box(c, x, edge + 9 * u, 6 * u, 1.5 * u, "#bf7448");
}

const shapes = {
  shirt: ["#fa7152", "#a03d32", "M32 0Q50 20 68 0L85 6L100 32L81 44L76 34L80 100Q50 95 20 100L24 34L19 44L0 32L15 6Z"],
  jeans: ["#467fba", "#1e4772", "M10 0L90 0L99 98L61 100L49 37L39 100L1 98Z"],
  socks: ["#ffcb4e", "#99502a", "M10 0H47V85Q47 100 32 100H13Q-7 97 2 78L10 68ZM53 0H90V68L98 78Q107 97 87 100H68Q53 100 53 85Z"],
  towel: ["#39baaa", "#126c6c", "M13 0Q45 3 87 0L91 100Q57 97 9 100Z"],
  sheet: ["#e4dcff", "#7562ae", "M6 0H94L99 100Q73 97 58 99Q33 96 1 100Z"],
  quilt: ["#f498b2", "#a13559", "M8 0H92Q100 3 97 11L99 92Q99 100 91 100Q50 98 9 100Q0 100 1 92L3 11Q0 3 8 0"],
};

function garment(c, type, x, y, width, height, danger = false, dirty = false) {
  const [base, outline, shape] = shapes[type];
  const cut = new Path2D(shape);
  c.save();
  c.translate(x - width / 2, y);
  c.scale(width / 100, height / 100);
  path(c, cut, base);
  c.save();
  c.clip(cut);
  if (type === "socks") {
    for (const a of [15, 28]) box(c, 0, a, 100, 6, "#f45939");
    for (const a of [3, 97]) oval(c, a, 90, 20, 18, cream);
    for (const a of [28, 72]) flower(c, a, 53, 6);
  } else if (type === "shirt") {
    path(c, "M28 0Q50 29 72 0M1 28L21 40M79 40L99 28", null, cream, 5);
    path(c, "M24 92Q50 89 76 92", null, "#b84434", 1.5);
    flower(c, 52, 48, 10);
  } else if (type === "towel") {
    for (let i = 0; i < 100; i += 10) box(c, i, 0, 3, 100, "#ffffff24");
    for (const a of [10, 16, 77, 85, 91]) box(c, 0, a, 100, a === 77 ? 5 : 2, cream);
    for (let i = 0; i < 3; i++) path(c, `M14 ${43 + 6 * i}q9-6 18 0t18 0t18 0t18 0`, null, "#c3fff0", 2.4);
  } else if (type === "jeans") {
    box(c, 0, 0, 100, 7, "#254c80");
    path(c, "M0 18Q32 21 34 5M100 18Q68 21 66 5M50 6V23M17 7L10 94M83 7L90 94", null, "#ffa95c", 1);
    oval(c, 50, 4, 4, 1.6, "#ffbc64");
    box(c, 0, 92, 100, 8, "#89b8de");
    box(c, 0, 91, 100, 1, outline);
    path(c, "M16 50l16-2M67 62l20 2", null, "#c2dcff80", 3);
  } else if (type === "sheet") {
    for (let i = 0; i < 100; i += 22) box(c, i, 0, 10, 100, "#c1abe365");
    for (let i = 10; i <= 90; i += 16) {
      box(c, 0, i, 100, 3, "#ba9fe05c");
      for (const j of [22, 66]) {
        local(c, j + (i % 32 === 10 ? 0 : 12), i + 1, 1, () => {
          c.scale(1, 0.37);
          flower(c, 0, 0, 7, "#fff9fc");
        });
      }
    }
    box(c, 0, 96, 100, 2, "#8977c2");
  } else {
    for (let i = -100; i <= 100; i += 33) {
      path(c, `M${i} 0l100 100M${100 - i} 0l-100 100`, null, "#fff2cc", 1.6);
    }
    for (const a of [5, 95]) box(c, 0, a - 3, 100, 6, "#c94969");
    for (const a of [1, 93]) box(c, a, 0, 6, 100, "#c94969");
  }
  path(c, "M0 0H40L24 100H5ZM60 7L69 100H76Z", "#ffffff28");
  path(c, "M76 0H100V100H83Z", "#632a4a2e");
  if (danger) {
    box(c, 0, 89, 100, 12, "#e13c24");
    for (let i = -10; i < 100; i += 24) path(c, `M${i} 99l16-9`, null, cream, 5);
  }
  if (dirty) {
    path(c, "M0 81Q25 94 44 85T83 87L100 81V110H0Z", "#703720");
    oval(c, 25, 78, 7, 3, "#7b3f28");
    oval(c, 69, 81, 10, 3, "#7b3f28");
  }
  c.restore();
  path(c, cut, null, outline, Math.min(4, 250 / (height + width)));
  c.restore();
}

function basket(c, x, y, u, type) {
  local(c, x, y, u, () => {
    oval(c, 0, 67, 83, 9, "#92542540");
    path(c, "M-58 4Q-56-71 0-68Q56-71 58 4", null, wood, 10);
    path(c, "M-58 4Q-56-71 0-68Q56-71 58 4", null, "#ecaa51", 6);
    oval(c, 0, 0, 77, 20, wood);
    if (type) {
      const height = 50 + TYPES[type].length * 0.62;
      garment(c, type, 0, 8 - height, type === "socks" ? 60 : 81, height);
    }
    const weave = new Path2D("M-74 1Q0 14 74 1L61 60Q57 73-57 63Q-61 62-64 55Z");
    path(c, weave, gradient(c, 0, 68, "#e69a44", "#ffc969", "#cf7e39"), wood, 3);
    c.save();
    c.clip(weave);
    for (let i = 0; i < 6; i++) {
      const yy = i * 11;
      for (let j = -5; j <= 5; j++) box(c, j * 18 + i % 2 * 9, yy, 9, 11, "#ab522c55", 3);
      path(c, `M-73 ${yy}q72 8 146 1`, null, "#ad5e2e", 2);
    }
    c.restore();
    path(c, "M-74 0Q0 15 74 0", null, wood, 12);
    path(c, "M-74 0Q0 15 74 0", null, "#ffbd56", 7);
    for (let j = -6; j <= 6; j++) path(c, `M${j * 11} ${4 - j * j / 6}l-3 7`, null, "#ba622c", 2);
  });
}

function peg(c, x, y, s, label, selected) {
  local(c, x, y, s, () => {
    if (selected) {
      oval(c, 0, -2, 21, 21, "#ffe85a");
    }
    c.save();
    c.rotate(0.1);
    box(c, -6, -19, 12, 30, selected ? "#4ed999" : "#ee994a", 2, wood, 2);
    box(c, -4, -18, 4, 27, "#ffdb83", 1);
    oval(c, 0, -2, 4.5, 4.5, wood);
    oval(c, 0, -2, 2, 2, "#ecd6ae");
    c.restore();
    if (label) {
      oval(c, 0, -32, 12, 12, selected ? "#105e50" : "#fffef3");
      c.fillStyle = selected ? "white" : "#245156";
      c.font = 'bold 16px "Avenir Next", system-ui, sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(label, 0, -32);
    }
  });
}

function sun(c, x, y, size) {
  local(c, x, y, size, () => {
    oval(c, 0, 0, 51, 51, "#fff6b666");
    for (let i = 0; i < 12; i++) {
      c.rotate(TAU / 12);
      box(c, -3, 36, 6, 13, "#fff2a5", 3);
    }
    oval(c, 0, 0, 32, 32, "#fff8cb");
    oval(c, 0, 0, 29, 29, "#ffd350");
    for (const side of [-1, 1]) {
      oval(c, side * 11, -3, 2, 4, wood);
      oval(c, side * 17, 5, 5, 3, "#ff9865");
    }
    path(c, "M-6 6Q0 14 6 6", null, wood, 2.5);
  });
}

function tutorial(c, { w, h, u, xs, top }, t, reduced) {
  const a = reduced ? 0.6 : Math.min(1, Math.max(0, (t - 0.2) / 1.15));
  const f = a * a * (3 - 2 * a);
  const x = w / 2 + (xs[3] - w / 2) * f;
  const y = h * 0.78 + (top - h * 0.78) * f;
  c.save();
  c.globalAlpha = Math.min(0.76, (1.8 - t) * 3);
  c.setLineDash([4 * u, 9 * u]);
  path(c, `M${w / 2} ${h * 0.78}L${xs[3]} ${top}`, null, "#17665d", 4 * u);
  c.setLineDash([]);
  local(c, x, y, u, () => {
    c.rotate(-0.36);
    oval(c, 1, 0, 13, 13, "#fff59b");
    path(c, "M-6 23V1C-6-8 5-8 5 0V14Q10 9 15 16Q21 12 25 19Q36 15 36 27Q36 50 24 57H2L-19 32Q-23 20-6 27Z", "#fffdf2", "#714020", 3);
    box(c, -2, 52, 32, 10, "#ffb431", 4, wood, 2);
  });
  c.restore();
}

function fit(canvas, w, h) {
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const c = canvas.getContext("2d");
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  c.lineJoin = c.lineCap = "round";
  return c;
}

export function resize(game) {
  const w = game.clientWidth;
  const h = game.clientHeight;
  const u = Math.min(w / 390, h / 700, 1.55);
  game.style.setProperty("--u", u + "px");
  const step = Math.min((w - 40 * u) / 8, h * 0.151);
  const xs = Array.from({ length: 9 }, (_, i) => w / 2 + (i - 4) * step);
  const mud = h * 0.655;
  const top = mud - Math.min(h * 0.38, w * 0.79);
  const size = { w, h, u, top, mud, step, xs, unit: (mud - top) / HEIGHT };
  yard(fit(game.querySelector("#yard"), w, h), size);
  size.c = fit(game.querySelector("#line"), w, h);
  return size;
}

export function thumbnail(canvas, type) {
  const c = fit(canvas, 84, 48);
  const height = 28 + TYPES[type].length / 4;
  garment(c, type, 42, (48 - height) / 2, type === "socks" ? 30 : 41, height);
}

function lineAt(size, hung, t) {
  return size.xs.map((_, i) => size.top + sag(hung, i, t) * size.unit);
}

// Each drag sample has one target for both the painted highlight and release.
export function targetAt(size, round, x, y) {
  const { xs, step, u } = size;
  const ys = lineAt(size, round.hung, round.time);
  let target = null;
  let best = Infinity;
  for (let i = 1; i <= 7; i++) {
    if (round.hung.some(item => item.slot === i)) continue;
    const dx = x - xs[i], dy = y - ys[i];
    if (Math.abs(dx) > step * 0.76 || dy < -54 * u || dy > 76 * u) continue;
    const distance = dx * dx + dy * dy;
    if (distance < best) {
      best = distance;
      target = i;
    }
  }
  return target;
}

export function geometry(size, round, target) {
  const { xs, top, mud, w, h } = size;
  const preview = target ? [...round.hung, { type: round.queue[0], slot: target, at: 0 }] : null;
  return { xs, top, mud, w, h, ys: lineAt(size, round.hung, round.time),
    preview: preview && lineAt(size, preview, Infinity) };
}

const display = ["socks", "shirt", "jeans", "sheet", "towel", "quilt", "socks"];

export function paint(size, round, { drag, demo, reduced, sinceEnd }) {
  const { c, u, w, h, step, xs, mud, top, unit } = size;
  const title = !round;
  const hung = title ? display.map((type, i) => ({ type, slot: i + 1 })) : round.hung;
  const ys = title ? xs.map((_, i) => top + Math.sin(i * Math.PI / 8) * unit * (size.cover ? 21 : 13))
    : lineAt(size, hung, round.time);
  const margins = title ? [] : gaps(hung, round.time);
  const pegSize = Math.min(step / 34, 1.24 * u);
  if (!size.cover) c.clearRect(0, 0, w, h);
  if (round?.phase === "done" && round.reason !== "mud") {
    sun(c, w * 0.91, top * 0.6, u * 0.44);
  }
  const rope = new Path2D();
  xs.forEach((x, i) => rope.lineTo(x, ys[i]));
  path(c, rope, null, "#593521", u * 5.5);
  path(c, rope, null, "#e6ad62", u * 2.2);
  c.setLineDash([5 * u, 6 * u]);
  path(c, rope, null, cream, u * 1.6);
  c.setLineDash([]);

  hung.forEach(({ type, slot }, i) => {
    const x = xs[slot], y = ys[slot];
    const gap = margins[i];
    const dirty = gap <= 1e-8;
    const danger = gap < 10 && !dirty;
    const shake = !reduced && danger ? 1.6 * Math.sin(round.time * 46) : 0;
    const width = Math.min(step * 0.9, u * (type === "socks" ? 54 : 90));
    const height = Math.min(TYPES[type].length * unit, mud - y);
    garment(c, type, x + shake, y, width, height, danger, dirty);
    if (danger) {
      local(c, x + shake, y + height - 18 * u, Math.min(u, width / 30), () => {
        path(c, "M0-14L14 10H-14Z", "#d9341a", cream, 2);
        box(c, -1.6, -6, 3.2, 8, cream, 1);
        oval(c, 0, 5, 1.8, 1.8, cream);
      });
    }
    if (dirty && !reduced && sinceEnd < 0.55) {
      const a = sinceEnd / 0.55;
      for (let j = -4; j <= 4; j++) {
        oval(c, x + j * u * (7 + 14 * a), mud - 4 * a * (1 - a) * (32 + 24 * Math.cos(j * 7)) * u,
          5 * u * (1 - a), 9 * u * (1 - a), wood, j * 0.24);
      }
    }
  });
  if (drag?.target) {
    const predicted = geometry(size, round, drag.target).preview;
    const dash = new Path2D();
    xs.forEach((x, i) => dash.lineTo(x, predicted[i]));
    c.setLineDash([7 * u, 6 * u]);
    path(c, dash, null, "#fffdf0", 5 * u);
    path(c, dash, null, "#166154", 2.5 * u);
    c.setLineDash([]);
  }
  if (round?.phase === "playing") {
    const type = round.queue[0];
    basket(c, w / 2, h * 0.825, u, drag ? null : type);
    if (drag) {
      const height = (62 + TYPES[type].length * 0.82) * u;
      const width = (type === "socks" ? 73 : 98) * u;
      // Tuck the lifted garment between the HUD and the numbered peg.
      const bottom = drag.target ? ys[drag.target] - 47 * pegSize : drag.y - 24 * u;
      const x = Math.max(width / 2, Math.min(w - width / 2, drag.x));
      const scale = drag.target ? Math.min(1, Math.max(25, bottom - h * 0.12) / height) : 1;
      garment(c, type, x, bottom - height * scale, width * scale, height * scale);
    }
  }
  for (let i = 1; i <= 7; i++) {
    const free = !hung.some(item => item.slot === i);
    peg(c, xs[i], ys[i], pegSize, free && round?.phase === "playing" ? i : null, drag?.target === i);
  }
  if (demo) tutorial(c, size, round.time, reduced);
}

// Draw the title scene square, keeping the mud in frame and the table out.
export function cover() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 600;
  const c = canvas.getContext("2d");
  c.lineJoin = c.lineCap = "round";
  const xs = Array.from({ length: 9 }, (_, i) => 28 + 68 * i);
  const size = { c, xs, w: 600, h: 600, top: 116, mud: 538, unit: 4.22, u: 1.48, step: 68, cover: true };
  yard(c, size, false);
  paint(size, null, {});
  return canvas.toDataURL("image/webp", 0.94);
}
