# Adding a game

Read this when the task is a new game. `g/fill/` is the reference.

1. Find the game's core keyword first: a phrase people already search for this kind of game,
   checked in Google Trends and on the first page of Google results. The page is written around it.
2. Copy the file layout of `g/fill/` to `g/<slug>/`: `rules.js`, `scene.js`, `main.js`,
   `<slug>.css`, `cover.webp`. The `index.html` files are written by `tools/build.py`.
3. Write the rules in `rules.js` as functions of game time. Draw in `scene.js`. Keep input, round
   state, sound and texts in `main.js`, and open the page with `openGamePage(SLUG, { onPlay, onRetry })`.
4. End a round with `page.showResult({ headline, caption, shareText })` and record `play`,
   `replay` and `result` events with `record()`.
5. Expose `window.gameTest` (see `checking-a-game.md`) and use its `cover()` to make
   `cover.webp`: 600×600, no interface on it.
6. Add the game at the end of `site/games.json` with `slug`, `released`, `category`, `name`,
   `pitch`, `keyword`, `title` (keyword first, under ~47 characters so the site name still fits in
   60), `description` (150–160 characters, with the keyword) and `h1`, each in both languages.
7. Write `site/content/games/<slug>.en.html` (800+ words: how to play, what makes it hard, scoring,
   tips, FAQ; the keyword leads the two-word frequency table) and a shorter `<slug>.zh.html`.
8. Run `python3 tools/build.py`, then check the page source shows the text, and play the game.
9. Add the game's local address to "Run it locally" in `README.md`.
