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
  },
  {
    "slug": "bowling",
    "released": "2026-12-06",
    "name": {
      "en": "Bowling",
      "zh": "保龄球"
    },
    "pitch": {
      "en": "Up to ten balls in a minute. Pick your line, time your release, and knock down as many pins as you can.",
      "zh": "60 秒内最多投 10 球。看准方向，掌握松手时机，尽量多击倒球瓶。"
    }
  },
  {
    "slug": "clothesline",
    "released": "2026-12-13",
    "name": {
      "en": "Clothesline",
      "zh": "晾衣绳"
    },
    "pitch": {
      "en": "Drag laundry to the pegs. Heavy loads earn more. One muddy hem wipes out your score.",
      "zh": "把衣物拖到夹子上，越重分越高。一角碰泥就清零，记得及时收工！"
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
