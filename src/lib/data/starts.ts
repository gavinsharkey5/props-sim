/**
 * Every NFL game's starting quarterbacks, from nflverse's schedule (ESPN's game log doesn't say who started).
 * The schedule names the wrong man in about 2% of games. Snap counts find the doubtful ones (he sat out,
 * someone played more or, in recent seasons, anyone else played at all), and ESPN's list of who started settles them.
 */
import { unstable_cache } from "next/cache";
import type { Starts } from "../starts";
import { getJson } from "./espn";
import { nflverseCsv } from "./snaps";

type Row = Record<string, string>;
/** nflverse's player id -> his other ids and first season */
export type Qbs = Record<string, { espn: string; pfr: string; from: number }>;
/** `dates`: ESPN athlete id -> US Eastern dates */
export interface SeasonStarts { dates: Record<string, string[]>; through: string }

const SNAPS_FROM = 2012; // the first season with snap counts

/** ESPN ids of everyone who started for a team, by "game id team". Missing when ESPN didn't say. */
export type Official = Record<string, string[]>;
export interface Doubt { key: string; event: string; home: boolean }

/** One season's starts, and the games that need ESPN's word. `snaps` is null before snap counts began: then the schedule is taken as it is.
 *  `closely` also asks about games he played most of but shared: the other man may have started and left after a snap. */
export function parseStarts(games: Row[], snaps: Row[] | null, qbs: Qbs, official: Official = {}, closely = false): SeasonStarts & { doubts: Doubt[] } {
  const byPfr = new Map(Object.values(qbs).filter((q) => q.pfr).map((q) => [q.pfr, q]));
  const played = new Map<string, { pfr: string; n: number }[]>();
  for (const r of snaps ?? []) {
    const n = Number(r.offense_snaps), k = `${r.game_id} ${r.team}`;
    if (!(n > 0) || (r.position !== "QB" && !byPfr.has(r.pfr_player_id))) continue;
    if (!played.has(k)) played.set(k, []);
    played.get(k)!.push({ pfr: r.pfr_player_id, n });
  }
  const out: SeasonStarts & { doubts: Doubt[] } = { dates: {}, through: "", doubts: [] };
  for (const g of games) {
    if (!g.home_score || !g.away_score) continue; // upcoming games name who is expected to start
    for (const home of [true, false]) {
      const key = `${g.game_id} ${home ? g.home_team : g.away_team}`, named = qbs[home ? g.home_qb_id : g.away_qb_id];
      const on = played.get(key)?.sort((a, b) => b.n - a.n);
      if (snaps && !on) continue; // snap counts come a day or so after the game
      let who = named ? [named.espn] : [];
      if (on && (!named || named.pfr) && (named?.pfr !== on[0].pfr || (closely && on.length > 1))) {
        out.doubts.push({ key, event: g.espn, home });
        const ids = on.flatMap((p) => byPfr.get(p.pfr)?.espn ?? []), said = ids.filter((id) => official[key]?.includes(id));
        if (said.length) who = said; // two can start the same game
        else if (!named || !on.some((p) => p.pfr === named.pfr)) who = ids.slice(0, 1);
      }
      for (const id of who) (out.dates[id] ??= []).push(g.gameday);
      if (g.gameday > out.through) out.through = g.gameday;
    }
  }
  return out;
}

const MONTH = 30 * 86400;
/** Who ESPN says started for one team in one game, kept for a month; empty when it didn't say. */
async function espnStarters({ event, home }: Doubt): Promise<string[]> {
  const url = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${event}/competitions/${event}`;
  const game = await getJson<{ competitors?: { id: string; homeAway: string }[] }>(url, MONTH);
  const team = game?.competitors?.find((c) => (c.homeAway === "home") === home);
  const list = team && await getJson<{ entries?: { playerId: number | string; starter?: boolean }[] }>(`${url}/competitors/${team.id}/roster`, MONTH);
  return (list?.entries ?? []).filter((e) => e.starter).map((e) => String(e.playerId));
}

const schedule = unstable_cache(async () =>
  (await nflverseCsv("schedules/games.csv")).filter((g) => g.home_score && g.away_score)
    .map(({ game_id, season, gameday, home_team, away_team, home_score, away_score, home_qb_id, away_qb_id, espn }): Row => ({ game_id, season, gameday, home_team, away_team, home_score, away_score, home_qb_id, away_qb_id, espn })),
["nfl-qb-schedule-v2"], { revalidate: 6 * 3600, tags: ["nflverse"] });

const quarterbacks = unstable_cache(async (): Promise<Qbs> =>
  Object.fromEntries((await nflverseCsv("players/players.csv")).filter((p) => p.position === "QB" && p.gsis_id && p.espn_id).map((p) => [p.gsis_id, { espn: p.espn_id, pfr: p.pfr_id, from: Number(p.rookie_season) || 0 }])),
["nfl-qb-ids-v1"], { revalidate: 86400, tags: ["nflverse"] });

const seasonStarts = (season: number, hours: number, closely: boolean) => unstable_cache(async () => {
  const [games, qbs, snaps] = await Promise.all([schedule(), quarterbacks(), season < SNAPS_FROM ? null : nflverseCsv(`snap_counts/snap_counts_${season}.csv`)]);
  const mine = games.filter((g) => g.season === String(season));
  const official: Official = {};
  const { doubts } = parseStarts(mine, snaps, qbs, {}, closely);
  const next = async () => { for (let d = doubts.pop(); d; d = doubts.pop()) official[d.key] = await espnStarters(d); };
  await Promise.all(Array.from({ length: 12 }, next)); // 12 at a time, to go easy on ESPN
  const { dates, through } = parseStarts(mine, snaps, qbs, official, closely);
  return { dates, through };
}, ["nfl-qb-starts-v3", String(season), String(closely)], { revalidate: hours * 3600, tags: ["nflverse"] })();

/** The dates of every game he started, from his first season on. */
export async function qbStarts(espnId: string): Promise<Starts> {
  const [games, qbs] = await Promise.all([schedule(), quarterbacks()]);
  const cur = Math.max(...games.map((g) => Number(g.season)));
  const from = Math.min(Object.values(qbs).find((q) => q.espn === espnId)?.from || cur - 1, cur - 1);
  const all = await Promise.all(Array.from({ length: cur - from + 1 }, (_, i) => cur - i).map((y) => seasonStarts(y, y === cur ? 6 : 24 * 30, y >= cur - 1)));
  return { dates: all.flatMap((s) => s.dates[espnId] ?? []).sort(), through: all.reduce((d, s) => (s.through > d ? s.through : d), "") };
}
