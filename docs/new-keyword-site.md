# Launching a keyword site (single-game site)

When a new game starts to be searched for by name, launch a site on a domain that is that
name (for example `somegame.com`) within hours. Its home page is the game itself: the first
screen is the playable game, then an article of 800+ words, then more games. More games can be
added later as pages of their own, but the first screen of the home page never changes.

The site is written by `tools/build.py` from a folder `sites/<domain>/` into
`sites/<domain>/out/`, a complete static site that is deployed as it is. `out/` is not
committed. `sites/example-game.com/` is a working example (do not deploy it).

## 1. Check the keyword and register the domain

1. Check that people search the game's name: Google Trends, and the suggestions and first page of
   Google for the name and for "<name> game", "<name> online", "<name> unblocked".
2. Register the exact-match domain, `.com` first (`<name>.com`, `<name>game.com`, `play<name>.com`).
   Registering through Cloudflare saves the DNS step for Cloudflare Pages.
3. For a game made by someone else: the game must be embeddable and its owner must allow it.
   Check that the game page can be framed:

   ```bash
   curl -sI https://their-site.example/game/ | grep -i -E "x-frame-options|content-security-policy"
   ```

   No `X-Frame-Options` and no `frame-ancestors` in the policy means it can be framed. Prefer the
   embed address the developer publishes (itch.io embed, the developer's own embed link).

## 2. Create the site folder

```bash
cp -r sites/example-game.com sites/<domain>
rm -rf sites/<domain>/out
```

Then edit `sites/<domain>/site.json`. All texts are plain English strings.

| Field | What to write |
| --- | --- |
| `name` | Site name, usually the keyword in title case ("Pour Game"). Shown in the footer, legal pages, og:site_name. |
| `tagline` | One sentence about the site (WebSite description in the home page's JSON-LD). |
| `origin` | `https://<domain>`, no trailing slash. Canonical, og, sitemap and `CNAME` are written from it. |
| `xHandle`, `contactEmail` | As in `site/site.json`. |
| `ga4`, `pvuv` | A new GA4 measurement id for this domain; empty sends nothing. |
| `updated` | Today's date; the date on the privacy and terms pages and the sitemap. |
| `homeGame` | The game on the home page, see below. |
| `games` | Optional: more games, each with the same fields as `homeGame` plus `slug`; page at `/g/<slug>/`, text in `content/games/<slug>.en.html`. |
| `related` | Optional: slugs of games of the main site (`site/games.json`), linked under "More games" with their cover. |

`homeGame` (and each entry of `games`):

| Field | What to write |
| --- | --- |
| `local` | Slug of a game in this repository's `g/<slug>/`. Its code is copied into the site. |
| `iframe` | Instead of `local`: the `https://` address of an embeddable game of another site. |
| `slug` | Name of the game in addresses; for a `local` game it is the folder name and can be left out. |
| `aspect` | Iframe only: the widest shape of the frame, `"16/9"` (default) for landscape games, `"9/16"` for portrait games. The frame fills the first screen and never gets wider than the window. |
| `released` | Date the game goes up (datePublished, sitemap). Defaults to `updated`. |
| `category` | Genre, e.g. "Puzzle". |
| `name` | Name of the game (title card of a local game, cards, JSON-LD). |
| `pitch` | One sentence (title card of a local game, cards). |
| `keyword` | The search phrase the page is written for, usually the game's name. |
| `title` | Keyword first, 60 characters at most. On the home page this is the whole title: the domain is the brand, so no " – Site name" is added. |
| `description` | 150–160 characters, with the keyword. |
| `h1` | With the keyword, a little different from the title. |

An iframe game also needs a 600×600 picture at `sites/<domain>/covers/<slug>.webp` for og:image
and its card (without it the page has no og:image). A local game uses its `cover.webp`.

## 3. Write the page text

- `content/home.en.html`: the article under the game, 800+ words, in plain HTML (`<p>`,
  `<section><h2>`, `<ul>`, `<h3>` for the FAQ). The H1 is written from `site.json`; do not repeat it.
  Cover what searchers want: how to play, controls on phone and computer, scoring, tips, what makes
  the game different, FAQ.
- The keyword leads the two-word frequency table of the text and appears in the first sentence.
  Write the text new for this site: never copy the main site's page for the same game or the game
  developer's description, or the two pages compete as duplicates.
- `content/pages/about.en.html` (copied from the example) describes a one-game site. The privacy,
  terms and contact pages use the shared text in `site/content/pages/` unless a file of the same
  name is put in `content/pages/`. For a game of another site, write your own `about.en.html` and
  `terms.en.html` saying who made the game (the shared terms say the games belong to this site).
- Text and links go in these files, never into JavaScript.

## 4. Build and check

```bash
python3 tools/build.py --site sites/<domain>
```

It writes `sites/<domain>/out/` and prints search notes, for example
`home page: 995 words, "pour game" ×13`. Fix every note it adds after the counts (keyword missing
from the title, H1 or description; fewer than 800 words; description length).

Check it in a browser:

```bash
cd sites/<domain>/out && python3 -m http.server 8752
```

- Open http://localhost:8752/ in a phone-sized portrait view and on desktop. Play one round from
  the Play button to the result card with real input (a local game exposes `window.gameTest` for
  `snapshot()`), or check that the iframe game loads and plays.
- The page source has the text (search engines read the HTML as it is served):

  ```bash
  curl -s http://localhost:8752/ | grep -c "<h1>"            # 1
  curl -s http://localhost:8752/ | grep -c "a sentence from the article"   # 1
  curl -s http://localhost:8752/ | grep 'rel="canonical"'    # https://<domain>/
  ```

- The written files are current and the main site is unchanged:

  ```bash
  python3 tools/build.py --site sites/<domain> --check   # All pages are up to date.
  python3 tools/build.py --check                         # All pages are up to date.
  ```

`python3 -m http.server` does not serve `404.html`; GitHub Pages and Cloudflare Pages do.

Commit `sites/<domain>/` (not `out/`). Everything in the repository is also served by the main
site's GitHub Pages, so push it to `main` only when the owner agrees.

## 5. Deploy

Pick one. Both serve `out/` as it is, with `404.html`, `robots.txt`, `sitemap.xml` and `CNAME`.

### Cloudflare Pages (fastest)

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Upload assets (Direct Upload).
2. Project name: the domain without dots (`somegamecom`). Upload the folder `sites/<domain>/out`.
3. The site is live at `https://<project>.pages.dev/`. Check it there before adding the domain.
4. To update later: rebuild, then Create new deployment and upload `out/` again. (With Node
   installed, `npx wrangler pages deploy sites/<domain>/out --project-name <project>` does the same;
   it is not a tool of this repository.)

### GitHub Pages

1. Create an empty public repository named after the domain, then:

   ```bash
   git clone https://github.com/<user>/<domain>.git ../deploy-<domain>
   python3 tools/build.py --site sites/<domain> --out ../deploy-<domain>
   cd ../deploy-<domain> && git add -A && git commit -m "Publish <domain>" && git push
   ```

2. Repository Settings → Pages → Deploy from a branch → `main`, `/ (root)`. The custom domain is
   read from `CNAME`.
3. To update later: run the same build into `../deploy-<domain>`, commit and push there.

Use the default `out/` or a dedicated deploy folder outside this repository. Start with an
empty folder or a Git repository containing only its Git metadata. Rebuilding updates that
same site. If a domain changes, or old files remain from a removed game, use a fresh folder.
The builder checks for unexpected files and links before writing and never deletes them.
Game slugs use lowercase letters, digits, hyphens and underscores. Keep game assets in
`.js`, `.css` and `.webp` files. The shared kit also includes the vendor licence.

## 6. DNS

- **Cloudflare Pages:** project → Custom domains → Set up a custom domain → `<domain>`, then again
  for `www.<domain>`. With the domain's DNS on Cloudflare the records are added for you.
- **GitHub Pages:** at the DNS provider, for the apex `A` 185.199.108.153, 185.199.109.153,
  185.199.110.153, 185.199.111.153 and `AAAA` 2606:50c0:8000::153, 2606:50c0:8001::153,
  2606:50c0:8002::153, 2606:50c0:8003::153; for `www` a `CNAME` to `<user>.github.io`. Verify the
  domain under GitHub account Settings → Pages, then tick Enforce HTTPS once the certificate is ready.

Check:

```bash
dig +short <domain>
curl -sI https://<domain>/ | head -1                 # HTTP/2 200
curl -s https://<domain>/ | grep "<h1>"
curl -s https://<domain>/robots.txt https://<domain>/sitemap.xml | head
curl -sI https://<domain>/nope | head -1             # HTTP/2 404
```

## 7. Tell the search engines

1. Google Search Console → Add property → Domain → add the TXT record it gives. Then Sitemaps →
   `https://<domain>/sitemap.xml`, and URL Inspection → `https://<domain>/` → Request indexing.
2. Bing Webmaster Tools → Import from Google Search Console (or add the site and verify), then
   submit the same sitemap.
3. GA4: create a property and web stream for the domain, put the id in `ga4`, rebuild, redeploy.

## 8. Backlinks

- Post the site from the owner's X account; links in the owner's own posts carry
  `?utm_source=x&utm_medium=social&utm_campaign=owner_post`.
- Answer where people ask about the game (Reddit, Discord, forums) with a link when it helps.
- Submit it to web game directories and "games like" lists.
- For a game of another site: tell the developer and credit them; they may link back.
- Add the domain to `related` of the other keyword sites, and (if the owner agrees) link it from
  the main site.

## 9. Later changes

- The first screen of the home page never changes. Once the page ranks, its address stays, and
  its title, description and H1 change one at a time, by a word or two.
- A new game on the same site: an entry in `games` and its text in `content/games/<slug>.en.html`;
  it gets `/g/<slug>/` and appears under "More games" on the home page.
- After every change: build, `--check`, play it, redeploy.

## Checklist

- [ ] Keyword checked; domain registered; for a game of another site, embedding allowed.
- [ ] `sites/<domain>/site.json` filled in; title ≤ 60 characters, description 150–160, keyword in both and in the H1.
- [ ] `content/home.en.html` 800+ words, new text, keyword leads; about (and terms) right for this game.
- [ ] `python3 tools/build.py --site sites/<domain>` shows no notes after the counts.
- [ ] Played on phone size and desktop; page source shows the H1 and the article.
- [ ] `--check` passes for the site and for the main site.
- [ ] Deployed; DNS answers; `https://<domain>/` returns 200 and `/nope` 404.
- [ ] Search Console and Bing: property verified, sitemap submitted, home page indexing requested.
- [ ] GA4 id set and redeployed; first backlinks posted.
