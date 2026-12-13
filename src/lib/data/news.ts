import "server-only";
import type { Sport } from "../types";

/** Latest injury / status news per sport from ESPN's public injuries feed, trimmed for the ticker. */
export interface NewsItem { id: string; name: string; pos: string; team: string; status: string; text: string; long?: string; date: string; headshot?: string; espnId?: string }

const PATH: Record<Sport, string> = { NFL: "football/nfl", NBA: "basketball/nba", CFB: "football/college-football" };
const SKILL: Record<Sport, RegExp | null> = { NFL: /^(QB|RB|WR|TE|FB|K)$/, CFB: /^(QB|RB|WR|TE|FB|K)$/, NBA: null };
const TTL = 10 * 60_000;
const cache = new Map<Sport, { at: number; items: NewsItem[] }>();

interface EspnInjury {
  id: string; shortComment?: string; longComment?: string; status?: string; date?: string;
  athlete?: { id?: string; displayName?: string; headshot?: { href?: string }; position?: { abbreviation?: string }; team?: { abbreviation?: string }; links?: { href?: string }[] };
}

export async function getNews(sport: Sport): Promise<NewsItem[]> {
  const hit = cache.get(sport);
  if (hit && Date.now() - hit.at < TTL) return hit.items;
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/injuries`, { cache: "no-store" });
  if (!r.ok) throw new Error(`ESPN injuries ${r.status}`);
  const d = (await r.json()) as { injuries?: { injuries?: EspnInjury[] }[] };
  const cutoff = Date.now() - 4 * 86400e3;
  const items: NewsItem[] = [];
  for (const t of d.injuries ?? []) for (const i of t.injuries ?? []) {
    const a = i.athlete ?? {};
    const pos = a.position?.abbreviation ?? "";
    if (!i.shortComment || !i.date || Date.parse(i.date) < cutoff) continue;
    if (SKILL[sport] && !SKILL[sport]!.test(pos)) continue; // prop-relevant positions only
    const idFromLink = a.links?.find((l) => /\/id\/(\d+)/.test(l.href ?? ""))?.href?.match(/\/id\/(\d+)/)?.[1];
    items.push({
      id: i.id, name: a.displayName ?? "", pos, team: a.team?.abbreviation ?? "", status: i.status ?? "",
      text: i.shortComment, long: i.longComment, date: i.date, headshot: a.headshot?.href, espnId: a.id ?? idFromLink,
    });
  }
  items.sort((x, y) => y.date.localeCompare(x.date));
  const out = items.slice(0, 60);
  cache.set(sport, { at: Date.now(), items: out });
  return out;
}
