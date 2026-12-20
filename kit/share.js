// Links for posting a result to X and for following the author.
import { site, siteRoot } from "../site.config.js";
import { findGame } from "../catalog.js";
import { lang } from "./l10n.js";

// The address that goes into a post: the game's own page, in the sharer's language.
// That is g/<slug>/, or the root on a single-game site where the game is the home page.
// The utm tags let analytics count visits that come from players' posts.
export function gameLink(slug) {
  const url = new URL(`${lang === "zh" ? "zh/" : ""}${findGame(slug).path}`, siteRoot());
  url.searchParams.set("utm_source", "x");
  url.searchParams.set("utm_medium", "social");
  url.searchParams.set("utm_campaign", "player_share");
  return url.href;
}

export function postLink(slug, text) {
  const query = new URLSearchParams({ text, url: gameLink(slug) });
  return `https://x.com/intent/post?${query}`;
}

export function followLink() {
  const query = new URLSearchParams({ screen_name: site.xHandle });
  return `https://x.com/intent/follow?${query}`;
}

export function profileLink() {
  return `https://x.com/${encodeURIComponent(site.xHandle)}`;
}
