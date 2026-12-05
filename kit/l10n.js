// Two languages, each at its own address: English at the root, Chinese under /zh/.
// The page says which one it is in <html lang>, and where its other version is in
// data-alt-en / data-alt-zh (both written by tools/build.py).
const root = document.documentElement;

export const lang = root.lang.toLowerCase().startsWith("zh") ? "zh" : "en";

// say({ zh: "...", en: "..." }) returns the text for the current language.
export function say(texts) {
  return texts[lang] ?? texts.en;
}

// Links to both language versions of this page.
export function langSwitch() {
  const box = document.createElement("nav");
  box.className = "lang-switch";
  box.setAttribute("aria-label", "Language");
  for (const [code, label, href] of [
    ["zh", "中文", root.dataset.altZh],
    ["en", "EN", root.dataset.altEn],
  ]) {
    if (!href) continue;
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    if (code === lang) link.setAttribute("aria-current", "true");
    box.append(link);
  }
  return box;
}
