/**
 * Who starts, for the S badge on the injury bar. ESPN's depth chart alone isn't enough: it often drops
 * an injured starter to the bottom (Cade Cunningham as PG4), so how much a player has played counts too.
 *  NFL: first on the depth chart, or on the field for half the snaps in a typical game. For QBs, the team's snap leader.
 *  NBA: first on the depth chart, or started at least half of his games.
 *  CFB: ESPN has no depth charts, so nobody is marked.
 */
import { unstable_cache } from "next/cache";
import type { Sport } from "../types";
import { espnTeams, getJson, PATH, pool } from "./espn";
import { snapStarters } from "./snaps";

export interface DepthChart { depthchart?: { positions?: Record<string, { athletes?: { id: string }[] }> }[] }
const SLOTS: Partial<Record<Sport, RegExp>> = { NFL: /^(qb|rb|fb|te|wr\d*)$/, NBA: /^(pg|sg|sf|pf|c)$/ }; // not kick returners or defense

/** First player listed at each position. */
export function depthStarters(sport: Sport, d: DepthChart | null): string[] {
  return (d?.depthchart ?? []).flatMap((f) => Object.entries(f.positions ?? {})
    .flatMap(([slot, p]) => (SLOTS[sport]?.test(slot) && p.athletes?.[0] ? [p.athletes[0].id] : [])));
}

const depthChartStarters = (sport: Sport) => unstable_cache(async () => {
  const teams = await espnTeams(sport);
  const charts = await pool(teams, 10, (t) => getJson<DepthChart>(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/teams/${t.id}/depthcharts`, 6 * 3600));
  const ids = charts.flatMap((c) => depthStarters(sport, c));
  if (!ids.length) throw new Error(`no ${sport} depth charts`); // don't save an empty answer
  return ids;
}, ["depth-starters-v1", sport], { revalidate: 6 * 3600, tags: ["espn"] })();

interface AthleteStats { splits?: { categories?: { stats?: { name: string; value?: number }[] }[] } }
export function startsHalf(s: AthleteStats | null): boolean {
  const stat = (n: string) => s?.splits?.categories?.flatMap((c) => c.stats ?? []).find((x) => x.name === n)?.value ?? 0;
  return stat("gamesPlayed") > 0 && stat("gamesStarted") / stat("gamesPlayed") >= 0.5;
}

/** ESPN athlete ids, out of `ids`, who are starters. A source that fails is skipped. */
export async function findStarters(sport: Sport, ids: string[], now = new Date()): Promise<Set<string>> {
  if (sport === "CFB") return new Set();
  const failed = (e: unknown) => { console.warn(`${sport} starters`, e); return [] as string[]; };
  const y = now.getUTCFullYear(), m = now.getUTCMonth(); // 0 = January
  const played = sport === "NFL"
    ? snapStarters(m < 7 ? y - 1 : y)
    : pool(ids, 10, async (id) => {
        const season = m >= 8 ? y + 1 : y; // ESPN names an NBA season by the year it ends
        const s = await getJson<AthleteStats>(`https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/seasons/${season}/types/2/athletes/${id}/statistics/0`, 12 * 3600);
        return startsHalf(s) ? id : "";
      });
  const [depth, use] = await Promise.all([depthChartStarters(sport).catch(failed), played.catch(failed)]);
  const all = new Set([...depth, ...use]);
  return new Set(ids.filter((id) => all.has(id)));
}
