import "server-only";
import type { Sport } from "../types";

/**
 * Finds a real news story behind an injury update. Looked up only when someone clicks, from Google News' public RSS search,
 * with Bing News as the backup. ESPN's feed gives the status, but its player pages rarely have a story.
 */
export interface Article { title: string; source: string; url: string; at: number }

const TTL = 15 * 60_000;
const DAYS = 7;
const cache = new Map<string, { at: number; article: Article | null }>();

/** Outlets with their own reporting. Unknown sites need a much better headline match to win. */
const TRUSTED = /\b(espn|nfl\.com|nba\.com|nfl network|cbs ?sports|nbc ?sports|fox sports|yahoo|the athletic|new york times|associated press|ap news|reuters|usa today|sports illustrated|si\.com|bleacher report|hoops ?rumors|pro football rumors|rotowire|fantasypros|the ringer|clutchpoints|sb nation|sporting news|msn|aol|[a-z0-9]+ wire|hogs haven|niners nation|247sports|on3|(?:post|times|tribune|herald|globe|news|star|journal|inquirer|free press|chronicle|sentinel|gazette|dispatch|sun|courier|mlive|oregonlive|cleveland\.com|nj\.com|al\.com|masslive))\b/i;
/** Short fantasy notes, not full stories: fine when there is nothing better. */
const BLURB = /rotowire|fantasypros|\bNews: |\bInjury: |^\S+'s? [^:]{3,40}: /i;
const JUNK = /who should i start|start.{0,6}sit|fantasy outlook|\bstats\b|prediction|best bets|\bodds\b|player props|dfs|waiver|trade value|mock draft|highlights$/i;
const INJURY = /injur|ruled out|\bout\b|questionable|doubtful|probable|inactive|\bactive\b|return|sidelined|miss|\bstatus\b|\bIR\b|reserve|surgery|day-to-day|exits?|leaves|hurt|sprain|strain|concussion|suspen|activate|cleared|playing tonight|update/i;
const TEAM_REPORT = /inactives|inactive list|injury report|injuries|injury (?:news|update|status)|who's (?:in|out)|who’s (?:in|out)/i;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").replace(/\./g, "").toLowerCase();
const noSuffix = (name: string) => plain(name).replace(/\s+(jr|sr|ii|iii|iv|v)$/, "").trim();
const unescape = (s: string) => s.replace(/^<!\[CDATA\[|\]\]>$/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();

/** Reads Google's and Bing's RSS. Bing wraps the story's address in its own link, so that is unwrapped. */
export function parseRss(xml: string): Article[] {
  const tag = (item: string, t: string) => unescape(item.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, "i"))?.[1] ?? "");
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].flatMap(([, item]) => {
    let url = tag(item, "link");
    try {
      const u = new URL(url);
      if (/(^|\.)bing\.com$/.test(u.hostname)) url = u.searchParams.get("url") ?? "";
      if (new URL(url).protocol !== "https:") return [];
    } catch { return []; }
    const source = tag(item, "source") || tag(item, "News:Source") || new URL(url).hostname.replace(/^www\./, "");
    const full = tag(item, "title");
    const title = full.endsWith(` - ${source}`) ? full.slice(0, -source.length - 3) : full;
    const at = Date.parse(tag(item, "pubDate"));
    return title && Number.isFinite(at) ? [{ title, source, url, at }] : [];
  });
}

/** The best story about this player: named in the headline, about the injury, from a known outlet, and recent. */
export function pickArticle(list: Article[], name: string, now = Date.now()): Article | null {
  const full = noSuffix(name), last = full.split(" ").slice(1).join(" ") || full;
  const has = (title: string, n: string) => new RegExp(`(^|[^a-z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(plain(title));
  let best: Article | null = null, top = 0;
  for (const a of list) {
    const age = (now - a.at) / 86400e3;
    if (age > DAYS || JUNK.test(a.title)) continue;
    const named = has(a.title, full) ? 5 : has(a.title, last) ? 3 : 0;
    const trusted = TRUSTED.test(a.source);
    // a team injury report that doesn't name the player still beats nothing, from a known outlet
    if (!named && !(trusted && TEAM_REPORT.test(a.title))) continue;
    const score = 1 + named + (INJURY.test(a.title) ? 2 : 0) + (trusted ? 5 : 0) - (BLURB.test(`${a.source} ${a.title}`) || BLURB.test(a.title) ? 2 : 0) - 2 * Math.max(0, age); // yesterday's story is often out of date
    if (score > top) { top = score; best = a; }
  }
  return best;
}

const LEAGUE: Record<Sport, string> = { NFL: "NFL", NBA: "NBA", CFB: "college football" };
const query = (sport: Sport, name: string, team = "") => `"${name.replace(/"/g, "")}" ${team || LEAGUE[sport]} injury`;
const google = (q: string) => search(`https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:${DAYS}d`)}&hl=en-US&gl=US&ceid=US:en`);

async function search(url: string): Promise<Article[]> {
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000), headers: { "User-Agent": "Mozilla/5.0" } });
    return r.ok ? parseRss(await r.text()) : [];
  } catch { return []; }
}

export async function findArticle(sport: Sport, name: string, team = ""): Promise<Article | null> {
  const key = `${sport}|${name}|${team}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.article;
  const article =
    // by team and by league: each finds stories the other misses
    pickArticle((await Promise.all([google(query(sport, name, team)), google(query(sport, name))])).flat(), name) ??
    pickArticle(await search(`https://www.bing.com/news/search?q=${encodeURIComponent(query(sport, name, team))}&format=rss`), name);
  if (article) cache.set(key, { at: Date.now(), article }); // a miss may be a failed search, so it is tried again next time
  return article;
}

/** When no story fits: a news search for the player. */
export const articleSearchUrl = (sport: Sport, name: string, team = "") =>
  `https://news.google.com/search?q=${encodeURIComponent(query(sport, name, team))}&hl=en-US&gl=US&ceid=US:en`;
