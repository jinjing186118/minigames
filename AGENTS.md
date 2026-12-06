# AGENTS.md — Mini Games

## What this is

A static site of small 3D browser games, English first with a Chinese version; a result is shared
to X, and the pages are written to be found through Google search.
Plain HTML, CSS and ES modules plus a vendored three.js r149. No package manager, no backend.
One build step: `tools/build.py` (Python standard library only) writes the pages from `site/`, and
the written files are committed, so the files in the repository are still the site.

## Architecture map

```
site/               # what the pages are written from: the only place to edit page text and settings
  site.json         # site name, tagline, origin, X account, season length, contact email, GA4 and PVUV.ai ids
  games.json        # published games, oldest first: name, pitch, core keyword, title, description, H1
  content/games/<slug>.<en|zh>.html   # the text under each game (how to play, tips, FAQ)
  content/pages/<page>.en.html        # about, privacy, terms, contact
tools/build.py      # writes everything marked "Written by tools/build.py"; --check fails when stale
sites/<domain>/     # a single-game keyword site (home page = one game): site.json, content/home.en.html
  out/              # written by `build.py --site`, deployed as it is to its own domain; not committed
docs/new-keyword-site.md   # how to launch a keyword site, from the domain to Search Console
site.config.js, catalog.js          # written from site.json and games.json, read by the games at run time
index.html, zh/index.html, home.css # the list of games and the season progress
g/<slug>/index.html, zh/g/<slug>/index.html   # written game pages: head, game column, text, more games
about/ privacy/ terms/ contact/ 404.html robots.txt sitemap.xml   # written
kit/page.css        # header, footer, language links, game cards, readable text
kit/                # code shared by every game
  gamepage.js       # page frame: title card, result card, share and follow links (openGamePage)
  l10n.js           # say({ zh, en }); the language comes from <html lang>, the switch links to the other address
  clock.js          # game time in seconds (createClock, everyFrame); can be driven by hand in tests
  stage3d.js        # WebGL view that lowers its own resolution on slow devices
  sound.js          # synthesized sound
  share.js          # X post, follow and profile links; the game's address is `path` in catalog.js
  telemetry.js      # record(name, detail) → gtag, and isLocal
  vendor/           # three.min.js, loaded as a classic script that sets window.THREE
g/<slug>/           # one game; its address is also the address that gets shared
  rules.js          # the rules as plain functions, no drawing
  scene.js          # the 3D picture
  main.js           # input, round state, sound, texts, window.gameTest
  <slug>.css, cover.webp
```

`g/fill/` is the reference game.

## Ground rules (conventions)

- **Imports:** relative paths with the `.js` extension. Nothing is loaded from a CDN;
  third-party code goes in `kit/vendor/` with its licence. The one exception, agreed by the owner:
  the GA4 and PVUV.ai scripts, added by the inline snippet `build.py` writes into every head, only
  when their ids are set in `site.json` and never on localhost.
- **Written files:** never edit a file that starts with "Written by tools/build.py"; edit `site/`
  or `build.py`, run `python3 tools/build.py`, and commit both.
- **Languages:** each language has its own address (English at the root, Chinese under `zh/`).
  Game code reads the language from `<html lang>`; there is no `?lang=` and no browser detection.
- **Texts:** every text a player sees inside a game is `say({ zh: "…", en: "…" })` with both
  languages (`kit/l10n.js`). Page text lives in `site/`.
- **Search:** every game page targets one core keyword that people actually search
  (`keyword` in `games.json`): it starts the title, is in the H1 and the description, and leads
  the word-frequency table of the English text (800+ words). Text and links must be in the written
  HTML, never added by JavaScript. Once a page ranks, its address never changes and its title,
  description and H1 change one at a time, by a word or two.
- **Site-wide values:** edit them in `site/site.json` and rebuild; canonical, og and sitemap
  addresses are all written from `origin`.
- **Catalog order:** add a game at the end of `site/games.json`. Reordering or inserting changes the
  number and season of every later game.
- **Rules are separate from the picture:** `rules.js` has no DOM, no three.js and no clock. Outcomes
  are computed from game time, not counted per frame, so they are the same at any frame rate
  (`g/fill/rules.js`, `g/mine/rules.js`).
- **Time:** game time comes from `createClock()`; the time of an input is `clock.timeOf(event)`.
  Games do not call `Date.now()` or `performance.now()`.
- **Sound:** synthesized through `kit/sound.js` (`ping`, `noiseSource`, `soundOut`). No audio files.
- **Analytics:** events go through `record()` in `kit/telemetry.js`, which reports nothing on localhost.
  Shared links carry `utm_source=x&utm_medium=social&utm_campaign=player_share` (`kit/share.js`);
  links in the owner's own posts use `utm_campaign=owner_post`.
- **Storage:** wrap every `localStorage` call in `try`/`catch`; private mode throws
  (`stored()` and `store()` in `g/mine/main.js`).
- **Page frame:** `openGamePage()` returns `null` when the game is framed by another site, so a
  game starts with `if (page) start();`.
- **Test hook:** on localhost or with `?test`, a game sets `window.gameTest` with at least
  `snapshot()` and `advance(seconds)`.
- **Git workflow:** GitHub Pages publishes the root of `main`, so a push to `main` is a release.
  Unfinished work stays on another branch.

## Where new code goes

- **A new game:** a new `g/<slug>/` with the same files as `g/fill/`, one entry at the end of
  `site/games.json` and its text in `site/content/games/`, then rebuild. Steps:
  `.agents/references/new-game.md`.
- **Code a second game needs:** move it to `kit/`. Code only one game uses stays in `g/<slug>/`.
- **A shared 3D helper** (lights, camera framing): `kit/stage3d.js`, next to `addDaylight`.
- **A single-game keyword site:** a new `sites/<domain>/` copied from `sites/example-game.com/`;
  game code stays in `g/<slug>/` (or the game is an iframe), page text in that folder. Steps:
  `docs/new-keyword-site.md`.
- **A site-wide setting:** a field in `site/site.json` (add it to `site_config()` in `build.py` if the
  games need it at run time).
- **A new analytics event:** a `record("name", { game: SLUG, … })` call; no direct `gtag`.
- **A new shared sound primitive:** `kit/sound.js`; a game's own sounds are built in its `main.js`.

## Working principles (agent steering)

- **Verify:** before handing over a game, play it from the title card to the result card in a
  real browser with real input, in a phone-sized portrait view and on desktop. Jumping ahead with
  `window.gameTest` does not count as this check.
- **Design calls:** decide gameplay, feel and look yourself, as a senior game producer would. Ask
  only when a choice changes the direction of the product.
- **Simplest thing:** add no framework, build tool or dependency unless the owner has agreed to it.
- **Plan first:** small changes are done directly. For a new game or a change to shared code in
  `kit/`, show the plan and wait for agreement before writing code.

## Commands

- build: `python3 tools/build.py` · check that written pages are current: `python3 tools/build.py --check`
- single-game site: `python3 tools/build.py --site sites/<domain>` writes `sites/<domain>/out/`
  (`--check` to verify it, `--out DIR` to write into a deploy repository); serve it with
  `python3 -m http.server 8752` from `out/`
- run: `python3 -m http.server 8741`, then http://localhost:8741/ (ES modules do not load from `file://`)
- install, lint, type-check, test: none exist. A game is checked in a browser through
  `window.gameTest`: `.agents/references/checking-a-game.md`.

## On-demand context

- Adding a game → `.agents/references/new-game.md`
- Launching a single-game keyword site → `docs/new-keyword-site.md`
- Checking a game from a script, making a cover image → `.agents/references/checking-a-game.md`
- What is not built yet → "Not done yet" in `README.md`
