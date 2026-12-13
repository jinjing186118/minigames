// Written by tools/build.py from site/games.json. Edit that file and run it again.
// Published games, oldest first. Season and number are derived from the position.
import { site } from "./site.config.js";

const published = [
  {
    "slug": "fill",
    "released": "2026-11-16",
    "name": {
      "en": "Fill It to the Brim",
      "zh": "倒满"
    },
    "pitch": {
      "en": "Pour water as close to the brim as you can without spilling.",
      "zh": "把水倒到离杯口尽可能近，但不能溢出来。"
    }
  },
  {
    "slug": "mine",
    "released": "2026-11-16",
    "name": {
      "en": "Dig for Gold",
      "zh": "挖金矿"
    },
    "pitch": {
      "en": "Thirty seconds, one pick. The deeper you dig, the richer the gold.",
      "zh": "30 秒，一把镐。挖得越深，金子越值钱。"
    }
  },
  {
    "slug": "interrupt",
    "released": "2026-12-13",
    "name": {
      "en": "Cut the Boss Off",
      "zh": "别让他说完"
    },
    "pitch": {
      "en": "Tap a row once to cut in. Wait longer to score more.",
      "zh": "点一下整行打断老板，越晚拍分越高。"
    }
  }
];

export const catalog = published.map((game, index) => ({
  ...game,
  number: index + 1,
  season: Math.floor(index / site.gamesPerSeason) + 1,
  numberInSeason: (index % site.gamesPerSeason) + 1,
  path: `g/${game.slug}/`,
  cover: `g/${game.slug}/cover.webp`,
}));

export function findGame(slug) {
  return catalog.find((game) => game.slug === slug) ?? null;
}
