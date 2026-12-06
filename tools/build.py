#!/usr/bin/env python3
"""Writes the static pages of the site from site/ (site.json, games.json, content/).

Search engines read the HTML a page is served with, not what JavaScript adds later, so every
page's title, text, game list and links are written here. Run after changing anything in site/:

    python3 tools/build.py          # write the pages
    python3 tools/build.py --check  # fail if a written page is out of date

Only the standard library is used. The written files are committed: the repository stays the site.
"""
import html
import json
import posixpath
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
        f'<!doctype html>\n<html lang="{HTML_LANG[lang]}"{data_alt}>\n{GENERATED}\n<head>\n'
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


def legal_page(site, page):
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
    body = (SRC / "content" / "pages" / f"{page}.en.html").read_text()
    for key, value in fill.items():
        body = body.replace("{{" + key + "}}", value)
    alternates = {"en": d}
    return (
        head(
            site, "en", d,
            title=f'{LEGAL_TITLES[page].format(name=name)} | {name}',
            description=LEGAL_DESCRIPTIONS[page].format(name=name),
            alternates=alternates,
            css=["kit/page.css"],
        )
        + "<body>\n"
        f'<header class="top"><a class="top__name" href="{esc(rel(d, ""))}">{esc(name)}</a></header>\n'
        f'<main class="article">\n{body.strip()}\n</main>\n'
        + footer(site, "en", d, alternates)
        + "</body>\n</html>\n"
    )


def not_found_page(site):
    # Served for any missing address, so links are absolute from the site root.
    base = base_path(site)
    name = site["name"]["en"]
    return (
        f'<!doctype html>\n<html lang="en">\n{GENERATED}\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f'<title>{T["not_found"]["en"]} | {esc(name)}</title>\n<meta name="robots" content="noindex">\n'
        f'<link rel="icon" href="data:,">\n<link rel="stylesheet" href="{base}kit/page.css">\n</head>\n<body>\n'
        f'<header class="top"><a class="top__name" href="{base}">{esc(name)}</a></header>\n'
        f'<main class="article"><h1>{T["not_found"]["en"]}</h1>'
        f'<p>This page does not exist. <a href="{base}">See all games</a>.</p>'
        f'<p lang="zh-Hans">{T["not_found"]["zh"]}。<a href="{base}zh/">看看全部游戏</a>。</p></main>\n'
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
        entries.append(f"  <url>\n    <loc>{root + path}</loc>\n    <lastmod>{lastmod}</lastmod>{alt}\n  </url>")

    newest = max(game["released"] for game in games)
    home_alts = {code: page_dir("home", code) for code in LANGS}
    for code in LANGS:
        entry(page_dir("home", code), newest, home_alts)
    for game in games:
        alts = {code: page_dir("game", code, game["slug"]) for code in LANGS}
        for code in LANGS:
            entry(page_dir("game", code, game["slug"]), game["released"], alts)
    for page in LEGAL:
        entry(page_dir(page, "en"), site["updated"])
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(entries)
        + "\n</urlset>\n"
    )


def site_config(site):
    data = {key: site[key] for key in ("name", "origin", "xHandle", "gamesPerSeason")}
    return (
        "// Written by tools/build.py from site/site.json. Edit that file and run it again.\n"
        f"export const site = {json.dumps(data, ensure_ascii=False, indent=2)};\n\n"
        "// Absolute URL of the site root, with a trailing slash.\n"
        "export function siteRoot() {\n"
        '  if (site.origin) return site.origin.replace(/\\/+$/, "") + "/";\n'
        '  return new URL("./", import.meta.url).href;\n'
        "}\n"
    )


def catalog(games):
    published = [{key: game[key] for key in ("slug", "released", "name", "pitch")} for game in games]
    return (
        "// Written by tools/build.py from site/games.json. Edit that file and run it again.\n"
        "// Published games, oldest first. Season and number are derived from the position.\n"
        'import { site } from "./site.config.js";\n\n'
        f"const published = {json.dumps(published, ensure_ascii=False, indent=2)};\n\n"
        "export const catalog = published.map((game, index) => ({\n"
        "  ...game,\n"
        "  number: index + 1,\n"
        "  season: Math.floor(index / site.gamesPerSeason) + 1,\n"
        "  numberInSeason: (index % site.gamesPerSeason) + 1,\n"
        "  path: `g/${game.slug}/`,\n"
        "  cover: `g/${game.slug}/cover.webp`,\n"
        "}));\n\n"
        "export function findGame(slug) {\n"
        "  return catalog.find((game) => game.slug === slug) ?? null;\n"
        "}\n"
    )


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
    # GitHub Pages serves the whole repository: keep crawlers off the sources the pages are
    # written from, or the same text would be found twice.
    files["robots.txt"] = (
        "User-agent: *\nAllow: /\n"
        + "".join(f"Disallow: /{path}/\n" for path in ("site", "sites", "tools", "docs", ".agents"))
        + f"\nSitemap: {root_url(site)}sitemap.xml\n"
    )
    files["sitemap.xml"] = sitemap(site, games)
    host = urlparse(site["origin"]).hostname or ""
    if host and not host.endswith("github.io"):
        files["CNAME"] = host + "\n"
    return files


def main():
    check = "--check" in sys.argv[1:]
    stale = []
    for path, content in outputs().items():
        target = ROOT / path
        if target.exists() and target.read_text() == content:
            continue
        stale.append(path)
        if not check:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content)
    if check:
        if stale:
            print("Out of date, run python3 tools/build.py:\n  " + "\n  ".join(stale))
            sys.exit(1)
        print("All pages are up to date.")
    else:
        print(f"Wrote {len(stale)} file(s)." + ("" if stale else " Nothing changed."))
        for path in stale:
            print("  " + path)


if __name__ == "__main__":
    main()
