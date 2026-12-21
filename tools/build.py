#!/usr/bin/env python3
"""Writes the static pages of the site from site/ (site.json, games.json, content/).

Search engines read the HTML a page is served with, not what JavaScript adds later, so every
page's title, text, game list and links are written here. Run after changing anything in site/:

    python3 tools/build.py          # write the pages
    python3 tools/build.py --check  # fail if a written page is out of date

Only the standard library is used. The written files are committed: the repository stays the site.

It also writes single-game sites: a keyword domain whose home page is one game, written from
sites/<domain>/ into sites/<domain>/out/ (not committed), ready to deploy as it is.
Steps: docs/new-keyword-site.md.

    python3 tools/build.py --site sites/<domain>           # write sites/<domain>/out/
    python3 tools/build.py --site sites/<domain> --check   # fail if out/ is out of date
    python3 tools/build.py --site sites/<domain> --out DIR # write somewhere else, e.g. a deploy repo
"""
import argparse
import html
import json
import os
import posixpath
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "site"
LANGS = ("en", "zh")
HTML_LANG = {"en": "en", "zh": "zh-Hans"}
LEGAL = ("about", "privacy", "terms", "contact")
GENERATED = "<!-- Written by tools/build.py from site/. Edit those files and run it again. -->"

T = {
    "home_title": {"en": "{name} – Free One-Minute Browser Games", "zh": "{name} - 一分钟就能玩完的免费网页小游戏"},
    "home_h1": {"en": "Free mini games you can play in a minute", "zh": "一分钟就能玩完的免费小游戏"},
    "season": {"en": "Season {season} · {n} / {per}", "zh": "第 {season} 季　{n} / {per}"},
    "all_games": {"en": "All games", "zh": "全部游戏"},
    "more_games": {"en": "More games", "zh": "更多游戏"},
    "home": {"en": "Home", "zh": "首页"},
    "about_h2": {"en": "About these games", "zh": "关于这些游戏"},
    "about_p": {
        "en": "Every game here is made from scratch and takes about a minute to play. They run in any modern "
        "browser on phones and computers, with nothing to download and no account to create. When a round "
        "ends you can share your result on X and challenge your friends. A new game is added regularly.",
        "zh": "这里的每一款游戏都是原创的，一局大约一分钟。手机和电脑的浏览器都能直接玩，不用下载，不用注册。"
        "每局结束后可以把成绩分享到 X，和朋友比一比。会定期上新游戏。",
    },
    "about": {"en": "About", "zh": "关于"},
    "privacy": {"en": "Privacy", "zh": "隐私"},
    "terms": {"en": "Terms", "zh": "条款"},
    "contact": {"en": "Contact", "zh": "联系"},
    "not_found": {"en": "Page not found", "zh": "页面不存在"},
}
LEGAL_TITLES = {"about": "About {name}", "privacy": "Privacy Policy", "terms": "Terms of Use", "contact": "Contact"}
LEGAL_DESCRIPTIONS = {
    "about": "{name} is a small collection of free one-minute browser games, made from scratch.",
    "privacy": "What information {name} collects when you play, and how it is used.",
    "terms": "The terms of use of {name}.",
    "contact": "How to reach {name}: bug reports, game ideas and feedback.",
}


def esc(text):
    return html.escape(text, quote=True)


def generated(site):
    """The note at the top of a written page. A single-game site names its own sources."""
    if "_source" not in site:
        return GENERATED
    source = site["_source"] or "site.json and content/"
    return f"<!-- Written by tools/build.py from {source}. Edit those files and run it again. -->"


def load():
    site = json.loads((SRC / "site.json").read_text())
    games = json.loads((SRC / "games.json").read_text())
    for index, game in enumerate(games):
        game["number"] = index + 1
        game["season"] = index // site["gamesPerSeason"] + 1
        game["number_in_season"] = index % site["gamesPerSeason"] + 1
        game["content"] = {lang: (SRC / "content" / "games" / f"{game['slug']}.{lang}.html").read_text() for lang in LANGS}
    return site, games


def root_url(site):
    return site["origin"].rstrip("/") + "/"


def base_path(site):
    path = urlparse(root_url(site)).path
    return path if path.endswith("/") else path + "/"


def page_dir(kind, lang, slug=None):
    prefix = "zh/" if lang == "zh" else ""
    if kind == "home":
        return prefix
    if kind == "game":
        return f"{prefix}g/{slug}/"
    return f"{kind}/"


def rel(frm, to):
    """Relative address from the directory `frm` to `to` (both relative to the site root)."""
    result = posixpath.relpath(to.rstrip("/") or ".", frm.rstrip("/") or ".")
    if to == "" or to.endswith("/"):
        return "./" if result == "." else result + "/"
    return result


def analytics(site):
    if not site.get("ga4") and not site.get("pvuv"):
        return ""
    # Never reported from a developer machine. gtag is defined before the game modules run,
    # so record() in kit/telemetry.js can send events from the first one.
    return (
        "<script>(function(){var h=location.hostname;"
        'if(!h||h==="localhost"||h==="127.0.0.1"||h==="[::1]")return;'
        f"var ga={json.dumps(site.get('ga4', ''))},pv={json.dumps(site.get('pvuv', ''))};"
        'if(ga){var s=document.createElement("script");s.async=true;'
        's.src="https://www.googletagmanager.com/gtag/js?id="+ga;document.head.appendChild(s);'
        "window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments)};"
        'gtag("js",new Date());gtag("config",ga);}'
        'if(pv){var p=document.createElement("script");p.defer=true;p.src="https://www.pvuv.ai/f.js";'
        'p.dataset.site=pv;p.dataset.api="https://in.pvuv.ai";document.head.appendChild(p);}'
        "})();</script>\n"
    )


def head(site, lang, d, *, title, description, alternates, css, image=None, jsonld=(), og_type="website"):
    """alternates: {lang: page dir} of every language version of this page."""
    canonical = root_url(site) + d
    links = [f'<link rel="canonical" href="{esc(canonical)}">']
    if len(alternates) > 1:
        for alt_lang, alt_dir in alternates.items():
            links.append(f'<link rel="alternate" hreflang="{HTML_LANG[alt_lang]}" href="{esc(root_url(site) + alt_dir)}">')
        links.append(f'<link rel="alternate" hreflang="x-default" href="{esc(root_url(site) + alternates["en"])}">')
    data_alt = "".join(f' data-alt-{alt_lang}="{esc(rel(d, alt_dir))}"' for alt_lang, alt_dir in alternates.items())
    og = [
        f'<meta property="og:type" content="{og_type}">',
        f'<meta property="og:site_name" content="{esc(site["name"][lang])}">',
        f'<meta property="og:title" content="{esc(title)}">',
        f'<meta property="og:description" content="{esc(description)}">',
        f'<meta property="og:url" content="{esc(canonical)}">',
    ]
    if image:
        og.append(f'<meta property="og:image" content="{esc(root_url(site) + image)}">')
    og.append('<meta name="twitter:card" content="summary">')
    styles = "".join(f'<link rel="stylesheet" href="{esc(rel(d, path))}">\n' for path in css)
    ld = "".join(
        f'<script type="application/ld+json">{json.dumps(item, ensure_ascii=False)}</script>\n' for item in jsonld
    )
    return (
        f'<!doctype html>\n<html lang="{HTML_LANG[lang]}"{data_alt}>\n{generated(site)}\n<head>\n'
        '<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
        f"<title>{esc(title)}</title>\n"
        f'<meta name="description" content="{esc(description)}">\n'
        + "\n".join(links + og)
        + '\n<link rel="icon" href="data:,">\n'
        + styles
        + analytics(site)
        + ld
        + "</head>\n"
    )


def lang_switch(d, alternates, lang):
    items = []
    for code, label in (("zh", "中文"), ("en", "EN")):
        if code not in alternates:
            continue
        current = ' aria-current="true"' if code == lang else ""
        items.append(f'<a href="{esc(rel(d, alternates[code]))}" hreflang="{HTML_LANG[code]}"{current}>{label}</a>')
    return f'<nav class="lang-switch" aria-label="Language">{"".join(items)}</nav>' if len(items) > 1 else ""


def footer(site, lang, d, alternates):
    links = " · ".join(f'<a href="{esc(rel(d, page_dir(page, "en")))}">{T[page][lang]}</a>' for page in LEGAL)
    x = f'<a href="https://x.com/{esc(site["xHandle"])}" rel="noopener" target="_blank">X @{esc(site["xHandle"])}</a>'
    return (
        '<footer class="foot">\n'
        f'<p class="foot__links">{links} · {x}</p>\n'
        f'{lang_switch(d, alternates, lang)}\n'
        f'<p class="foot__name">© {esc(site["name"][lang])}</p>\n'
        "</footer>\n"
    )


def card(game, lang, d):
    return (
        f'<li><a class="game-card" href="{esc(rel(d, page_dir("game", lang, game["slug"])))}">'
        f'<img src="{esc(rel(d, "g/" + game["slug"] + "/cover.webp"))}" alt="{esc(game["name"][lang])} – {esc(game["keyword"][lang])}" '
        'loading="lazy" width="600" height="600">'
        f'<span class="game-card__number">#{game["number"]:03d}</span>'
        f'<strong>{esc(game["name"][lang])}</strong>'
        f'<span class="game-card__pitch">{esc(game["pitch"][lang])}</span></a></li>'
    )


def home_page(site, games, lang):
    d = page_dir("home", lang)
    alternates = {code: page_dir("home", code) for code in LANGS}
    name = site["name"][lang]
    newest = games[-1]
    progress = newest["number_in_season"] / site["gamesPerSeason"] * 100
    jsonld = [
        {"@context": "https://schema.org", "@type": "WebSite", "name": name, "url": root_url(site) + d, "inLanguage": HTML_LANG[lang]},
        {
            "@context": "https://schema.org",
            "@type": "Organization",
            "name": site["name"]["en"],
            "url": root_url(site),
            "sameAs": [f"https://x.com/{site['xHandle']}"],
        },
    ]
    cards = "\n".join(card(game, lang, d) for game in reversed(games))
    season = T["season"][lang].format(season=newest["season"], n=newest["number_in_season"], per=site["gamesPerSeason"])
    return (
        head(
            site, lang, d,
            title=T["home_title"][lang].format(name=name),
            description=site["tagline"][lang],
            alternates=alternates,
            css=["kit/page.css", "home.css"],
            image=f"g/{newest['slug']}/cover.webp",
            jsonld=jsonld,
        )
        + "<body>\n"
        f'<header class="top"><a class="top__name" href="./">{esc(name)}</a>{lang_switch(d, alternates, lang)}</header>\n'
        '<main class="home">\n'
        f'<h1>{esc(T["home_h1"][lang])}</h1>\n'
        f'<p class="lede">{esc(site["tagline"][lang])}</p>\n'
        f'<section class="season"><p class="season__label">{esc(season)}</p>'
        f'<div class="season__track"><div class="season__done" style="width:{progress:g}%"></div></div></section>\n'
        f'<section id="games"><h2>{T["all_games"][lang]}</h2>\n<ol class="shelf">\n{cards}\n</ol></section>\n'
        f'<section class="about"><h2>{T["about_h2"][lang]}</h2><p>{esc(T["about_p"][lang])}</p></section>\n'
        "</main>\n"
        + footer(site, lang, d, alternates)
        + "</body>\n</html>\n"
    )


def game_page(site, games, game, lang):
    slug = game["slug"]
    d = page_dir("game", lang, slug)
    alternates = {code: page_dir("game", code, slug) for code in LANGS}
    home = page_dir("home", lang)
    name = site["name"][lang]
    url = root_url(site) + d
    jsonld = [
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": name, "item": root_url(site) + home},
                {"@type": "ListItem", "position": 2, "name": game["name"][lang], "item": url},
            ],
        },
        {
            "@context": "https://schema.org",
            "@type": "VideoGame",
            "name": game["name"][lang],
            "url": url,
            "description": game["description"][lang],
            "image": root_url(site) + f"g/{slug}/cover.webp",
            "genre": game["category"][lang],
            "gamePlatform": "Web browser",
            "applicationCategory": "Game",
            "inLanguage": HTML_LANG[lang],
            "datePublished": game["released"],
        },
    ]
    others = [other for other in reversed(games) if other["slug"] != slug][:8]
    more = (
        f'<section class="more"><h2>{T["more_games"][lang]}</h2>\n<ul class="shelf">\n'
        + "\n".join(card(other, lang, d) for other in others)
        + "\n</ul></section>\n"
        if others
        else ""
    )
    return (
        head(
            site, lang, d,
            title=f'{game["title"][lang]} | {name}',
            description=game["description"][lang],
            alternates=alternates,
            css=["kit/page.css", "kit/game.css", f"g/{slug}/{slug}.css"],
            image=f"g/{slug}/cover.webp",
            jsonld=jsonld,
        )
        + '<body class="game-page">\n<main>\n'
        '<div id="game" class="game"></div>\n'
        '<div class="sheet">\n<article class="article">\n'
        f'<nav class="crumbs" aria-label="Breadcrumb"><a href="{esc(rel(d, home))}">{esc(name)}</a> › '
        f'<span aria-current="page">{esc(game["name"][lang])}</span></nav>\n'
        f'<h1>{esc(game["h1"][lang])}</h1>\n'
        f'{game["content"][lang].strip()}\n'
        f"{more}"
        "</article>\n</div>\n</main>\n"
        + '<div class="sheet">\n' + footer(site, lang, d, alternates) + "</div>\n"
        + f'<script src="{esc(rel(d, "kit/vendor/three.min.js"))}"></script>\n'
        f'<script type="module" src="{esc(rel(d, f"g/{slug}/main.js"))}"></script>\n'
        "</body>\n</html>\n"
    )


def legal_page(site, page, body_path=None, alternates=None, description=None):
    d = page_dir(page, "en")
    name = site["name"]["en"]
    email = site.get("contactEmail", "")
    fill = {
        "name": esc(name),
        "origin": esc(root_url(site)),
        "updated": esc(site["updated"]),
        "x": esc(site["xHandle"]),
        "x_url": esc(f"https://x.com/{site['xHandle']}"),
        "contact_url": esc(rel(d, page_dir("contact", "en"))),
        "email_sentence": f' You can also email <a href="mailto:{esc(email)}">{esc(email)}</a>.' if email else "",
        "email_item": f'<li>Email: <a href="mailto:{esc(email)}">{esc(email)}</a></li>\n' if email else "",
    }
    body = (body_path or SRC / "content" / "pages" / f"{page}.en.html").read_text()
    for key, value in fill.items():
        body = body.replace("{{" + key + "}}", value)
    alternates = {"en": d} if alternates is None else alternates
    return (
        head(
            site, "en", d,
            title=f'{LEGAL_TITLES[page].format(name=name)} | {name}',
            description=description or LEGAL_DESCRIPTIONS[page].format(name=name),
            alternates=alternates,
            css=["kit/page.css"],
        )
        + "<body>\n"
        f'<header class="top"><a class="top__name" href="{esc(rel(d, ""))}">{esc(name)}</a></header>\n'
        f'<main class="article">\n{body.strip()}\n</main>\n'
        + footer(site, "en", d, alternates)
        + "</body>\n</html>\n"
    )


def not_found_page(site, back="See all games", zh=True):
    # Served for any missing address, so links are absolute from the site root.
    base = base_path(site)
    name = site["name"]["en"]
    zh_line = f'<p lang="zh-Hans">{T["not_found"]["zh"]}。<a href="{base}zh/">看看全部游戏</a>。</p>' if zh else ""
    return (
        f'<!doctype html>\n<html lang="en">\n{generated(site)}\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f'<title>{T["not_found"]["en"]} | {esc(name)}</title>\n<meta name="robots" content="noindex">\n'
        f'<link rel="icon" href="data:,">\n<link rel="stylesheet" href="{base}kit/page.css">\n</head>\n<body>\n'
        f'<header class="top"><a class="top__name" href="{base}">{esc(name)}</a></header>\n'
        f'<main class="article"><h1>{T["not_found"]["en"]}</h1>'
        f'<p>This page does not exist. <a href="{base}">{esc(back)}</a>.</p>'
        f"{zh_line}</main>\n"
        "</body>\n</html>\n"
    )


def sitemap(site, games):
    root = root_url(site)
    entries = []

    def entry(path, lastmod, alternates=None):
        alt = ""
        if alternates:
            alt = "".join(
                f'\n    <xhtml:link rel="alternate" hreflang="{HTML_LANG[code]}" href="{root + d}"/>' for code, d in alternates.items()
            )
            alt += f'\n    <xhtml:link rel="alternate" hreflang="x-default" href="{root + alternates["en"]}"/>'
        entries.append(f"  <url>\n    <loc>{root + path}</loc>\n    <lastmod>{lastmod}</lastmod>{alt}\n  </url>")

    # A game can join the catalog after release. Later page edits do not change the home pages.
    def listed(game):
        return game.get("listed", game["released"])

    newest = max(listed(game) for game in games)
    home_alts = {code: page_dir("home", code) for code in LANGS}
    for code in LANGS:
        entry(page_dir("home", code), newest, home_alts)
    for game in games:
        alts = {code: page_dir("game", code, game["slug"]) for code in LANGS}
        for code in LANGS:
            lastmod = game.get("lastmod", {}).get(code, listed(game))
            entry(alts[code], lastmod, alts)
    for page in LEGAL:
        entry(page_dir(page, "en"), site["updated"])
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(entries)
        + "\n</urlset>\n"
    )


def site_config(site, source="site/site.json"):
    data = {key: site[key] for key in ("name", "origin", "xHandle", "gamesPerSeason")}
    return (
        f"// Written by tools/build.py from {source}. Edit that file and run it again.\n"
        f"export const site = {json.dumps(data, ensure_ascii=False, indent=2)};\n\n"
        "// Absolute URL of the site root, with a trailing slash.\n"
        "export function siteRoot() {\n"
        '  if (site.origin) return site.origin.replace(/\\/+$/, "") + "/";\n'
        '  return new URL("./", import.meta.url).href;\n'
        "}\n"
    )


def catalog(games, source="site/games.json", paths=None):
    """paths: {slug: address of its page}, when a game is not at g/<slug>/ (single-game sites)."""
    published = [{key: game[key] for key in ("slug", "released", "name", "pitch")} for game in games]
    for entry in published if paths else ():
        entry["path"] = paths[entry["slug"]]
    return (
        f"// Written by tools/build.py from {source}. Edit that file and run it again.\n"
        "// Published games, oldest first. Season and number are derived from the position.\n"
        'import { site } from "./site.config.js";\n\n'
        f"const published = {json.dumps(published, ensure_ascii=False, indent=2)};\n\n"
        "export const catalog = published.map((game, index) => ({\n"
        "  ...game,\n"
        "  number: index + 1,\n"
        "  season: Math.floor(index / site.gamesPerSeason) + 1,\n"
        "  numberInSeason: (index % site.gamesPerSeason) + 1,\n"
        + ("" if paths else "  path: `g/${game.slug}/`,\n")
        + "  cover: `g/${game.slug}/cover.webp`,\n"
        "}));\n\n"
        "export function findGame(slug) {\n"
        "  return catalog.find((game) => game.slug === slug) ?? null;\n"
        "}\n"
    )


def robots(site, hidden=()):
    """hidden: folders kept off crawlers. GitHub Pages serves the whole repository of the main
    site, so the sources its pages are written from would otherwise be found as duplicate pages."""
    disallow = "".join(f"Disallow: /{path}/\n" for path in hidden)
    return f"User-agent: *\nAllow: /\n{disallow}\nSitemap: {root_url(site)}sitemap.xml\n"


def cname(site):
    """GitHub Pages reads the custom domain from a CNAME file at the root."""
    host = urlparse(site["origin"]).hostname or ""
    return host if host and not host.endswith("github.io") else None


def outputs():
    site, games = load()
    files = {"site.config.js": site_config(site), "catalog.js": catalog(games)}
    for lang in LANGS:
        files[page_dir("home", lang) + "index.html"] = home_page(site, games, lang)
        for game in games:
            files[page_dir("game", lang, game["slug"]) + "index.html"] = game_page(site, games, game, lang)
    for page in LEGAL:
        files[page_dir(page, "en") + "index.html"] = legal_page(site, page)
    files["404.html"] = not_found_page(site)
    files["robots.txt"] = robots(site, hidden=("site", "sites", "tools", "docs", ".agents"))
    files["sitemap.xml"] = sitemap(site, games)
    # Keep the main site's CNAME byte-for-byte identical to the deployed file.
    host = cname(site)
    if host:
        files["CNAME"] = host
    return files


# ---- Single-game sites ---------------------------------------------------------------------------
# A keyword domain whose home page is one game: the game fills the first screen, its article and
# more games follow below, and that first screen never changes. Written from sites/<domain>/
# (English only) into a folder that is deployed as it is. Steps: docs/new-keyword-site.md.

GAME_TEXT = ("name", "pitch", "keyword", "title", "description", "h1", "category")
SINGLE_ABOUT = "About {name}: who makes it and how to reach us."


def fail(message):
    sys.exit(f"build.py: {message}")


def english(value):
    """A single-game site writes plain English strings; the shared parts read {lang: text}."""
    return {"en": value} if isinstance(value, str) else value


def single_load(site_dir):
    site = json.loads((site_dir / "site.json").read_text())
    origin = urlparse(site["origin"])
    if origin.scheme != "https" or not origin.hostname or origin.username is not None or origin.query or origin.fragment:
        fail("use an https:// site origin without credentials, query or fragment")
    # A site can live outside this checkout. Do not publish its local path.
    site["_source"] = f"sites/{site_dir.name}/" if site_dir.parent == ROOT / "sites" else ""
    site["name"], site["tagline"] = english(site["name"]), english(site["tagline"])
    site.setdefault("gamesPerSeason", 10)  # catalog.js reads it; a single-game site shows no season
    home = site["homeGame"]
    games = [home] + site.get("games", [])
    for game in games:
        label = "homeGame" if game is home else game.get("slug", "a game in games")
        if ("local" in game) == ("iframe" in game):
            fail(f'{label}: give either "local" (a folder in g/) or "iframe" (an https:// address)')
        slug = game.get("local", game.get("slug", ""))
        if not isinstance(slug, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", slug):
            fail(f"{label}: use a single lowercase name for the game slug")
        if "local" in game:
            game.setdefault("slug", game["local"])
            if game["slug"] != game["local"]:
                fail(f'{label}: the slug of a local game is its folder name, "{game["local"]}"')
            if not (ROOT / "g" / game["local"] / "main.js").exists():
                fail(f'{label}: there is no game in g/{game["local"]}/')
        elif not game["iframe"].startswith("https://") or not urlparse(game["iframe"]).hostname:
            fail(f"{label}: the iframe address must start with https://")
        aspect = game.get("aspect", "16/9")
        if not re.fullmatch(r"\d+(\.\d+)?/\d+(\.\d+)?", aspect) or any(float(n) == 0 for n in aspect.split("/")):
            fail(f'{label}: aspect is written like "16/9"')
        missing = [key for key in ("slug",) + GAME_TEXT if key not in game]
        if missing:
            fail(f"{label}: missing " + ", ".join(missing))
        for key in GAME_TEXT:
            game[key] = english(game[key])
        game.setdefault("released", site["updated"])
        game["dir"] = "" if game is home else f"g/{game['slug']}/"
        text = site_dir / "content" / ("home.en.html" if game is home else f"games/{game['slug']}.en.html")
        if not text.exists():
            fail(f"{label}: write its text in {os.path.relpath(text, ROOT)}")
        game["content"] = {"en": text.read_text()}
        has_cover = "local" in game or (site_dir / "covers" / f"{game['slug']}.webp").exists()
        game["cover"] = f"g/{game['slug']}/cover.webp" if has_cover else None
    slugs = [game["slug"] for game in games]
    if len(set(slugs)) != len(slugs):
        fail("two games have the same slug")
    # Related games are games of the main site, linked there by their full address.
    main_site, main_games = load()
    by_slug = {game["slug"]: game for game in main_games}
    related = []
    for slug in site.get("related", []):
        if slug not in by_slug:
            fail(f'related: "{slug}" is not in site/games.json')
        game = by_slug[slug]
        related.append(
            {
                "name": game["name"],
                "pitch": game["pitch"],
                "keyword": game["keyword"],
                "href": root_url(main_site) + page_dir("game", "en", slug),
                "cover": f"related/{slug}.webp",
                "picture": ROOT / "g" / slug / "cover.webp",
            }
        )
    return site, games, related


def single_card(item, d):
    """A game of this site, or a related game of the main site (which has a full href)."""
    href = item["href"] if "href" in item else rel(d, item["dir"])
    name = item["name"]["en"]
    picture = (
        f'<img src="{esc(rel(d, item["cover"]))}" alt="{esc(name)} – {esc(item["keyword"]["en"])}" '
        'loading="lazy" width="600" height="600">'
        if item["cover"]
        else ""
    )
    return (
        f'<li><a class="game-card" href="{esc(href)}">{picture}<strong>{esc(name)}</strong>'
        f'<span class="game-card__pitch">{esc(item["pitch"]["en"])}</span></a></li>'
    )


def game_column(game):
    """The first screen: a game of this repository, or a game of another site in an iframe."""
    if "local" in game:
        return '<div id="game" class="game"></div>\n'
    width, height = game.get("aspect", "16/9").split("/")
    return (
        f'<div class="game game--frame" style="--aspect: {width} / {height}">'
        f'<iframe src="{esc(game["iframe"])}" title="{esc(game["name"]["en"])}" '
        'allow="autoplay; fullscreen; gamepad; clipboard-write" allowfullscreen></iframe></div>\n'
    )


def single_page(site, games, related, game):
    """The home page (the home game, d = "") or the page of another game of the site."""
    d = game["dir"]
    home = games[0]
    name = site["name"]["en"]
    url = root_url(site) + d
    video = {
        "@context": "https://schema.org",
        "@type": "VideoGame",
        "name": game["name"]["en"],
        "url": url,
        "description": game["description"]["en"],
        "image": root_url(site) + game["cover"] if game["cover"] else None,
        "genre": game["category"]["en"],
        "gamePlatform": "Web browser",
        "applicationCategory": "Game",
        "inLanguage": "en",
        "datePublished": game["released"],
    }
    video = {key: value for key, value in video.items() if value is not None}
    if d:
        title = f'{game["title"]["en"]} | {name}'
        crumbs = (
            f'<nav class="crumbs" aria-label="Breadcrumb"><a href="{esc(rel(d, ""))}">{esc(name)}</a> › '
            f'<span aria-current="page">{esc(game["name"]["en"])}</span></nav>\n'
        )
        first = {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": name, "item": root_url(site)},
                {"@type": "ListItem", "position": 2, "name": game["name"]["en"], "item": url},
            ],
        }
    else:
        # The keyword domain is the brand, so the home title is written whole in site.json.
        # A breadcrumb needs two levels; the home page has one, so it says what the site is.
        title = game["title"]["en"]
        crumbs = ""
        first = {
            "@context": "https://schema.org",
            "@type": "WebSite",
            "name": name,
            "url": root_url(site),
            "description": site["tagline"]["en"],
            "inLanguage": "en",
        }
    others = ([home] if d else []) + [other for other in reversed(games[1:]) if other is not game] + related
    more = (
        f'<section class="more"><h2>{T["more_games"]["en"]}</h2>\n<ul class="shelf">\n'
        + "\n".join(single_card(other, d) for other in others)
        + "\n</ul></section>\n"
        if others
        else ""
    )
    css = ["kit/page.css", "kit/game.css"]
    scripts = ""
    if "local" in game:
        slug = game["local"]
        css.append(f"g/{slug}/{slug}.css")
        scripts = (
            f'<script src="{esc(rel(d, "kit/vendor/three.min.js"))}"></script>\n'
            f'<script type="module" src="{esc(rel(d, f"g/{slug}/main.js"))}"></script>\n'
        )
    body_class = "game-page game-page--single" + ("" if d else " game-page--home")
    return (
        head(
            site, "en", d,
            title=title,
            description=game["description"]["en"],
            alternates={},
            css=css,
            image=game["cover"],
            jsonld=[first, video],
        )
        + f'<body class="{body_class}">\n<main>\n'
        + game_column(game)
        + '<div class="sheet">\n<article class="article">\n'
        + crumbs
        + f'<h1>{esc(game["h1"]["en"])}</h1>\n'
        + f'{game["content"]["en"].strip()}\n'
        + more
        + "</article>\n</div>\n</main>\n"
        + '<div class="sheet">\n' + footer(site, "en", d, {}) + "</div>\n"
        + scripts
        + "</body>\n</html>\n"
    )


def single_sitemap(site, games):
    root = root_url(site)
    newest = max([site["updated"]] + [game["released"] for game in games])
    rows = [("", newest)] + [(game["dir"], game["released"]) for game in games[1:]]
    rows += [(page_dir(page, "en"), site["updated"]) for page in LEGAL]
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(f"  <url>\n    <loc>{root + path}</loc>\n    <lastmod>{lastmod}</lastmod>\n  </url>" for path, lastmod in rows)
        + "\n</urlset>\n"
    )


def copies(src, dst):
    """Copy runtime assets only, excluding source pages, prototypes and local notes."""
    files = {}
    for path in sorted(src.rglob("*")):
        parts = path.relative_to(src).parts
        if any(part.startswith(".") for part in parts):
            continue
        if path.is_file() and path.suffix in (".js", ".css", ".webp", ".LICENSE"):
            files[posixpath.join(dst, *parts)] = path
    return files


def single_outputs(site_dir):
    site, games, related = single_load(site_dir)
    source = site["_source"] + "site.json"
    local = [game for game in games if "local" in game]
    files = {
        "site.config.js": site_config(site, source),
        "catalog.js": catalog(local, source, paths={game["slug"]: game["dir"] for game in local}),
    }
    for game in games:
        files[game["dir"] + "index.html"] = single_page(site, games, related, game)
    for page in LEGAL:
        own = site_dir / "content" / "pages" / f"{page}.en.html"
        files[page_dir(page, "en") + "index.html"] = legal_page(
            site, page,
            body_path=own if own.exists() else None,
            alternates={},
            description=SINGLE_ABOUT.format(name=site["name"]["en"]) if page == "about" else None,
        )
    files["404.html"] = not_found_page(site, back=f'Play {games[0]["name"]["en"]}', zh=False)
    files["robots.txt"] = robots(site)
    files["sitemap.xml"] = single_sitemap(site, games)
    files[".nojekyll"] = ""
    host = cname(site)
    if host:
        files["CNAME"] = host + "\n"
    # The game code and the shared kit, copied as they are; a local game's page is the one above.
    files.update(copies(ROOT / "kit", "kit"))
    for game in local:
        files.update(copies(ROOT / "g" / game["local"], f"g/{game['local']}"))
    for game in games:
        if "iframe" in game and game["cover"]:
            files[game["cover"]] = site_dir / "covers" / f"{game['slug']}.webp"
    for item in related:
        files[item["cover"]] = item["picture"]
    return games, files


def seo_notes(games):
    """What to fix before the site goes out: the keyword where it belongs, lengths, words."""
    for game in games:
        where = "home page" if not game["dir"] else game["dir"]
        keyword = game["keyword"]["en"].lower()
        notes = [f"the keyword is not in the {key}" for key in ("title", "h1", "description") if keyword not in game[key]["en"].lower()]
        text = html.unescape(re.sub(r"<[^>]+>", " ", game["content"]["en"]))
        words = len(text.split())
        if words < 800:
            notes.append("write 800+ words")
        if not 120 <= len(game["description"]["en"]) <= 160:
            notes.append(f'description is {len(game["description"]["en"])} characters, write 150-160')
        print(f'  {where}: {words} words, "{keyword}" ×{text.lower().count(keyword)}' + "".join(f"; {note}" for note in notes))


def check_deploy_dir(out, site_dir, files):
    """Refuse mixed deployments before writing anything. Never remove a user's files."""
    if out.is_symlink():
        fail("use a separate output folder, not a symlink")
    out = out.resolve()
    if out == ROOT or out == site_dir or out in site_dir.parents or out in ROOT.parents:
        fail("the output must be separate from the sources")
    if ".git" in out.parts:
        fail("keep generated files out of Git metadata")
    if ROOT in out.parents and site_dir not in out.parents:
        fail("--out must be outside this repository or inside the site folder")
    if site_dir in out.parents:
        top = out.relative_to(site_dir).parts[0]
        if top.startswith(".") or top in ("content", "covers"):
            fail("keep generated files out of site sources")
    for source in files.values():
        if isinstance(source, Path) and (not source.is_file() or source.resolve() != source):
            fail(f"missing or linked source asset: {source.name}")
    if not out.exists():
        return
    # An empty deployment repository may already have its Git metadata.
    if not out.is_dir():
        fail("use a folder for output")
    existing = set()
    for parent, folders, names in os.walk(out):
        if Path(parent) == out:
            folders[:] = [d for d in folders if d != ".git"]
        for name in folders + names:
            entry = Path(parent) / name
            key = entry.relative_to(out).as_posix()
            if entry.is_symlink() or (entry.is_file() and entry.stat().st_nlink > 1):
                fail(f"linked path in output: {key}")
            if entry.is_dir() and key in files:
                fail(f"expected a file in output: {key}")
            if not entry.is_dir() and key != ".git":
                if key not in files or not entry.is_file():
                    fail(f"unexpected file in output: {key}. Use a clean folder")
                existing.add(key)
    if existing:
        canonical = re.search(r'<link rel="canonical" href="[^"]+">', files["index.html"]).group()
        old_home = (out / "index.html").read_bytes() if "index.html" in existing else b""
        if b"<!-- Written by tools/build.py from " not in old_home or canonical.encode() not in old_home:
            fail("output belongs to a different site. Use a clean folder")


def write(files, out, check):
    """Writes what changed (text or a source file to copy) and returns the paths that did."""
    stale = []
    for path, content in files.items():
        target = out / path
        if isinstance(content, Path):
            content = content.read_bytes()
        else:
            content = content.encode("utf-8")
        if target.exists() and target.read_bytes() == content:
            continue
        stale.append(path)
        if not check:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
    return stale


class DirectoryArgument(argparse.Action):
    """An explicitly supplied directory must never fall back to a default target."""

    def __call__(self, parser, namespace, values, option_string=None):
        if not values.strip():
            raise argparse.ArgumentError(self, "expected a nonblank directory")
        if getattr(namespace, self.dest) is not None:
            raise argparse.ArgumentError(self, "specify this directory only once")
        setattr(namespace, self.dest, values)


def main():
    parser = argparse.ArgumentParser(
        description="Write the pages of the site, or of a single-game site.", allow_abbrev=False
    )
    parser.add_argument("--check", action="store_true", help="write nothing; fail if a written file is out of date")
    parser.add_argument("--site", action=DirectoryArgument, help="a single-game site folder, e.g. sites/example-game.com")
    parser.add_argument("--out", action=DirectoryArgument, help="where to write the single-game site (default: <site>/out)")
    args = parser.parse_args()
    if args.out is not None and args.site is None:
        parser.error("--out needs --site")
    games = None
    if args.site is not None:
        site_dir = Path(args.site)
        if not site_dir.is_absolute() and not site_dir.exists():
            site_dir = ROOT / site_dir
        site_dir = site_dir.resolve()
        if not (site_dir / "site.json").exists():
            fail(f"there is no site.json in {args.site}")
        out = Path(args.out) if args.out is not None else site_dir / "out"
        games, files = single_outputs(site_dir)
        check_deploy_dir(out, site_dir, files)
        command = f"python3 tools/build.py --site {args.site}" + (f" --out {args.out}" if args.out else "")
    else:
        files, out, command = outputs(), ROOT, "python3 tools/build.py"
    stale = write(files, out, args.check)
    if args.check:
        if stale:
            print(f"Out of date, run {command}:\n  " + "\n  ".join(stale))
            sys.exit(1)
        print("All pages are up to date.")
    else:
        print(f"Wrote {len(stale)} file(s)." + ("" if stale else " Nothing changed."))
        for path in stale:
            print("  " + path)
        if games:
            print(f"Site written to {out}\nSearch notes:")
            seo_notes(games)


if __name__ == "__main__":
    main()
