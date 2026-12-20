# Mini Games

A static site of small 3D browser games, English first with a Chinese version under `/zh/`.
Results are shared to X. The pages are written by `tools/build.py` from `site/` and committed, so
the files are served as they are.

## Change a page

Edit `site/` (`site.json`, `games.json`, `content/`), then:

```bash
python3 tools/build.py          # write the pages
python3 tools/build.py --check  # fails if a written page is out of date
```

## Run it locally

```bash
python3 -m http.server 8741
```

- List of games: http://localhost:8741/
- First game: http://localhost:8741/g/fill/
- Second game: http://localhost:8741/g/mine/
- Cut the Boss Off: http://localhost:8741/g/interrupt/ · http://localhost:8741/zh/g/interrupt/
- Bowling: http://localhost:8741/g/bowling/ · http://localhost:8741/zh/g/bowling/
- Clothesline: http://localhost:8741/g/clothesline/ · http://localhost:8741/zh/g/clothesline/

Open it through a server; the pages use ES modules and do not work from `file://`.

## A single-game site

For a keyword domain whose home page is one game (the game fills the first screen, an article
and more games follow), make a folder `sites/<domain>/` like `sites/example-game.com/`, then:

```bash
python3 tools/build.py --site sites/<domain>          # writes sites/<domain>/out/
python3 tools/build.py --site sites/<domain> --check  # fails if out/ is out of date
python3 tools/test_build.py                           # offline checks for both modes
```

`out/` is a complete static site (pages, game code, `kit/`, `robots.txt`, `sitemap.xml`, `CNAME`),
deployed as it is to GitHub Pages or Cloudflare Pages; it is not committed. The game is one of
this repository's games or an embeddable game of another site in an iframe. Steps from the domain
to Search Console: `docs/new-keyword-site.md`.

## Layout

| Path | What it is |
| --- | --- |
| `site/` | Site settings, games (oldest first) and page text. The only place to edit them. |
| `tools/build.py` | Writes the pages, `site.config.js`, `catalog.js`, `robots.txt` and `sitemap.xml`; with `--site`, a single-game site. |
| `sites/<domain>/` | A single-game keyword site: settings and page text; written into its `out/`. |
| `docs/` | How to launch a keyword site. |
| `index.html`, `zh/index.html`, `home.css` | The list of games and the season progress (written). |
| `kit/` | Code shared by every game: page frame, languages, share links, clock, sound, 3D stage. |
| `kit/vendor/` | three.js r149 (MIT, licence in `three.LICENSE`), served from the site itself. |
| `g/<slug>/` | One game. The address of the game is also the address that gets shared. |

## A game

`g/fill/` is the reference for the next ones:

- `index.html` — written by `tools/build.py`: head, the game column, the text under it, more games.
- `rules.js` — the rules as plain functions, no drawing.
- `scene.js` — the 3D picture.
- `main.js` — input, round state, sound, texts.
- `cover.webp` — 600×600 picture for the list, without any interface on it.

Texts inside a game are written as `say({ zh: "…", en: "…" })`. The language comes from the
address: English at the root, Chinese under `/zh/`.

## Checking a game from a script

On localhost, or with `?test` in the address, a game exposes `window.gameTest`:

- `snapshot()` — the current round.
- `advance(seconds)` — move game time by hand (real time stops driving the game after this).
- `press()` / `letGo()` — the player's input.
- `settle(level, { duck })` — end the round at a given water level.
- `cover()` — a clean mid-pour picture for the cover image.

## Not done yet

- The site is called Desk Break Games and moves to https://deskbreakgames.games (`origin` in
  `site/site.json`; the `CNAME` file is written from it). Until the domain's DNS points to GitHub
  Pages, the site is still served at https://jinjing186118.github.io/minigames/.
- Category pages and season recap page.
- No keyword site is live yet; `sites/example-game.com/` is only an example.
- A script that creates a new game from a template.
