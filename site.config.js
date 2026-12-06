// Written by tools/build.py from site/site.json. Edit that file and run it again.
export const site = {
  "name": {
    "en": "Desk Break Games",
    "zh": "Desk Break Games"
  },
  "origin": "https://deskbreakgames.games",
  "xHandle": "jinjing186118",
  "gamesPerSeason": 10
};

// Absolute URL of the site root, with a trailing slash.
export function siteRoot() {
  if (site.origin) return site.origin.replace(/\/+$/, "") + "/";
  return new URL("./", import.meta.url).href;
}
