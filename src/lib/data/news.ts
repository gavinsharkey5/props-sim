import "server-only";
import { fixAbbr } from "./espn";
import { findStarters } from "./starters";
import type { Injury } from "../injury";
import type { Sport } from "../types";

/** Latest injury / status news per sport from ESPN's public injuries feed, trimmed for the ticker. */
/** skill: QB / RB / WR / TE (every NBA player); prop: positions with props (skill players and kickers). */
export interface NewsItem { id: string; name: string; pos: string; team: string; status: string; text: string; long?: string; date: string; headshot?: string; espnId?: string; teamName?: string; injury?: string; back?: string; logo?: string; skill: boolean; prop: boolean; starter?: boolean }

const PATH: Record<Sport, string> = { NFL: "football/nfl", NBA: "basketball/nba", CFB: "football/college-football" };
const SKILL: Record<Sport, RegExp | null> = { NFL: /^(QB|RB|WR|TE|FB)$/, CFB: /^(QB|RB|WR|TE|FB)$/, NBA: null };
const PROP: Record<Sport, RegExp | null> = { NFL: /^(QB|RB|WR|TE|FB|K)$/, CFB: /^(QB|RB|WR|TE|FB|K)$/, NBA: null };
const TTL = 10 * 60_000;
const STARTERS_WAIT_MS = 6000;
interface News { items: NewsItem[]; injuries: Record<string, Injury> }
const cache = new Map<Sport, { at: number } & News>();

export interface EspnInjury {
  id: string; shortComment?: string; longComment?: string; status?: string; date?: string;
  athlete?: { id?: string; displayName?: string; headshot?: { href?: string }; position?: { abbreviation?: string }; team?: { abbreviation?: string; name?: string; logos?: { href?: string }[] }; links?: { href?: string; rel?: string[] }[] };
  details?: { type?: string; detail?: string; side?: string; returnDate?: string };
}

// "Jeremy Fowler of ESPN" / "Ian Rapoport of NFL Network and Adam Schefter of ESPN"
const PERSON = String.raw`(?:[A-Z][\w.'’-]*\s+){1,3}of\s+`;
const OUTLET = String.raw`([^,]+?)`;
const REPS = String.raw`${PERSON}${OUTLET}(?:,?\s+and\s+${PERSON}${OUTLET})*`;
const outletName = (o: string) => {
  const t = o.trim().replace(/^the\s+/, "");
  return /official site|official website/i.test(t) ? "team site" : t;
};
/** Drop who reported it and keep the outlet in parentheses: "..., Tom Pelissero of Netflix reports." -> "... (Netflix)" */
export function cleanNote(text: string): string {
  let s = text.trim();
  const outlets: string[] = [];
  const grab = (m: string) => {
    for (const x of m.matchAll(new RegExp(`${PERSON}${OUTLET}(?=,?\\s+and\\s|\\s+reports?\\b|\\s*[,.]|$)`, "g"))) outlets.push(outletName(x[1]));
    return "";
  };
  // ", Jeremy Fowler of ESPN reports." at the end
  s = s.replace(new RegExp(`,\\s*(${REPS})\\s+reports?\\.?\\s*$`), (_m, reps) => grab(reps));
  // ", per Ian Rapoport of NFL Network" / ", according to ..." anywhere
  s = s.replace(new RegExp(`,?\\s*\\b(?:per|according to)\\s+(${REPS})(?=\\s*(?:[,.]|$))`, "g"), (_m, reps) => grab(reps));
  // ", per the NFL's transaction log"
  s = s.replace(/,?\s*\bper the ([^,.]+)/g, (_m, src: string) => { outlets.push(src.replace(/'s\b/, "")); return ""; });
  s = s.replace(/\s+([,.])/g, "$1").replace(/,\s*\./g, ".").replace(/\.\s*$/, "").trim();
  const src = [...new Set(outlets)].join(" / ");
  return src ? `${s} (${src})` : s;
}

/** "Left" + "Ankle" + "Sprain" -> "L ankle sprain"; skips ESPN's "Not Specified" placeholders. */
export function shortInjury(d?: EspnInjury["details"]): string | undefined {
  if (!d) return undefined;
  const ok = (x?: string) => (x && !/not specified|other/i.test(x) ? x : "");
  const side = ok(d.side) ? `${d.side![0].toUpperCase()} ` : "";
  const type = ok(d.type).toLowerCase();
  const detail = ok(d.detail).toLowerCase();
  const out = `${side}${type}${detail && detail !== type ? ` ${detail}` : ""}`.trim();
  return out || undefined;
}
/** Expected return date as "Dec 19", only when it is still ahead. */
export function backDate(iso?: string, now = Date.now()): string | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (!Number.isFinite(t) || t < now - 12 * 3600e3) return undefined;
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export const athleteId = (a: NonNullable<EspnInjury["athlete"]>) => a.id ?? a.links?.find((l) => /\/id\/(\d+)/.test(l.href ?? ""))?.href?.match(/\/id\/(\d+)/)?.[1];

/** Everyone on the injury list who isn't Active, by our player id. No age limit: a player ruled out two weeks ago is still out. */
export function injuriesByPlayer(sport: Sport, list: EspnInjury[], now = Date.now()): Record<string, Injury> {
  const newest: Record<string, Injury> = {};
  for (const i of list) {
    const id = athleteId(i.athlete ?? {});
    if (!id || !i.status || !i.date) continue;
    const k = `${sport}-${id}`;
    if (!newest[k] || i.date > newest[k].date) newest[k] = { status: i.status, injury: shortInjury(i.details), back: backDate(i.details?.returnDate, now), date: i.date };
  }
  return Object.fromEntries(Object.entries(newest).filter(([, i]) => i.status !== "Active"));
}

/** The whole league's injury list, straight from ESPN. */
export async function fetchInjuries(sport: Sport): Promise<EspnInjury[]> {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/injuries`, { cache: "no-store" });
  if (!r.ok) throw new Error(`ESPN injuries ${r.status}`);
  const d = (await r.json()) as { injuries?: { injuries?: EspnInjury[] }[] };
  return (d.injuries ?? []).flatMap((t) => t.injuries ?? []);
}

export async function getNews(sport: Sport): Promise<News> {
  const hit = cache.get(sport);
  if (hit && Date.now() - hit.at < TTL) return hit;
  const list = await fetchInjuries(sport);
  const cutoff = Date.now() - 4 * 86400e3;
  const items: NewsItem[] = [];
  for (const i of list) {
    const a = i.athlete ?? {};
    const pos = a.position?.abbreviation ?? "";
    if (!i.shortComment || !i.date || Date.parse(i.date) < cutoff) continue;
    items.push({
      id: i.id, name: a.displayName ?? "", pos, team: fixAbbr(sport, a.team?.abbreviation ?? ""), status: i.status ?? "",
      skill: !SKILL[sport] || SKILL[sport]!.test(pos), prop: !PROP[sport] || PROP[sport]!.test(pos),
      text: cleanNote(i.shortComment), long: i.longComment, date: i.date, headshot: a.headshot?.href, espnId: athleteId(a), teamName: a.team?.name,
      injury: shortInjury(i.details), back: backDate(i.details?.returnDate), logo: a.team?.logos?.[0]?.href,
    });
  }
  items.sort((x, y) => y.date.localeCompare(x.date));
  // one entry per player: the most recent update
  const seen = new Set<string>();
  const latest = items.filter((n) => { const k = n.espnId ?? `${n.name}|${n.team}`; if (seen.has(k)) return false; seen.add(k); return true; });
  // the bar shows prop positions league-wide; a selected game also shows its other injured players
  const out = [...latest.filter((n) => n.prop).slice(0, 60), ...latest.filter((n) => !n.prop)].sort((x, y) => y.date.localeCompare(x.date));
  // starters get an S badge; the first lookup is slow, so the bar doesn't wait long for it
  const ids = out.flatMap((n) => (n.skill && n.espnId ? [n.espnId] : []));
  const starters = await Promise.race([findStarters(sport, ids, list).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), STARTERS_WAIT_MS))]);
  for (const n of out) if (n.espnId && starters?.has(n.espnId)) n.starter = true;
  const news = { at: Date.now(), items: out, injuries: injuriesByPlayer(sport, list) };
  if (starters) cache.set(sport, news); // try again next time if the starters weren't ready
  return news;
}
