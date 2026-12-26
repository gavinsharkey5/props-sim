/**
 * Defense vs position from ESPN box scores: how each team's opponents at each position have done
 * this season. The NBA (G / F / C) is built here; the NFL has its own definition in nflDefense.ts. Completed box scores never change, so each one is cached
 * for a month; the league roll-up is cached for a few hours.
 */
import { unstable_cache } from "next/cache";
import type { Sport } from "../types";
import { easternDate, espnTeams, fixAbbr, pool } from "./espn";
import { posGroup, posGroupsFor, type PosGroup } from "../positions";
import { withLines } from "./nflLines";
import { nflBoxScores, nflDefenseRows, nflDefenseTables } from "./nflDefense";

export const DEF_STATS = ["pts", "reb", "ast", "fg3m", "stl", "blk", "tov", "fga", "fg3a", "ftm"] as const;

/** [athleteId, name, group, minutes, ...DEF_STATS] */
type BoxRow = [string, string, PosGroup, number, ...number[]];
interface BoxTeam { tid: string; p: BoxRow[] }
interface BoxGame { id: string; date: string; t: BoxTeam[] }

const NBA = "basketball/nba";
const teamId = (abbr: string) => `NBA-${fixAbbr("NBA", abbr)}`;

async function fetchBox(eventId: string): Promise<BoxGame | null> {
  type Ath = { athlete: { id: string; displayName: string; position?: { abbreviation?: string } }; stats: string[]; didNotPlay?: boolean };
  type R = { header?: { competitions?: { date: string }[] }; boxscore?: { players?: { team: { abbreviation: string }; statistics: { names?: string[]; labels?: string[]; athletes: Ath[] }[] }[] } };
  try {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${NBA}/summary?event=${eventId}`, { cache: "no-store" });
    if (!r.ok) return null;
    const d = (await r.json()) as R;
    const teams = d.boxscore?.players ?? [];
    if (teams.length !== 2) return null;
    const out: BoxGame = { id: eventId, date: easternDate(d.header?.competitions?.[0]?.date ?? ""), t: [] };
    for (const t of teams) {
      const s = t.statistics[0];
      const names = (s?.names ?? s?.labels ?? []).map((x) => x.toUpperCase());
      const at = (k: string) => names.indexOf(k);
      const iMin = at("MIN"), iPts = at("PTS"), iFg = at("FG"), i3 = at("3PT"), iFt = at("FT"), iReb = at("REB"), iAst = at("AST"), iTo = at("TO"), iStl = at("STL"), iBlk = at("BLK");
      const n = (v: string | undefined) => { const x = parseFloat(v ?? ""); return isFinite(x) ? x : 0; };
      const pair = (v: string | undefined) => (v ?? "0-0").split("-").map(n);
      const p: BoxRow[] = [];
      for (const a of s?.athletes ?? []) {
        if (a.didNotPlay || !a.stats?.length) continue;
        const min = n(a.stats[iMin]);
        if (min <= 0) continue;
        const [, fga] = pair(a.stats[iFg]);
        const [fg3m, fg3a] = pair(a.stats[i3]);
        const [ftm] = pair(a.stats[iFt]);
        const vals: Record<string, number> = {
          pts: n(a.stats[iPts]), reb: n(a.stats[iReb]), ast: n(a.stats[iAst]), fg3m, stl: n(a.stats[iStl]), blk: n(a.stats[iBlk]),
          tov: n(a.stats[iTo]), fga, fg3a, ftm,
        };
        p.push([a.athlete.id, a.athlete.displayName, posGroup("NBA", a.athlete.position?.abbreviation || "F")!, min, ...DEF_STATS.map((k) => vals[k])]);
      }
      out.t.push({ tid: teamId(t.team.abbreviation), p });
    }
    return out;
  } catch {
    return null;
  }
}

const cachedBox = (eventId: string) => unstable_cache(() => fetchBox(eventId), ["nba-box-v2", eventId], { revalidate: 30 * 86400, tags: ["espn-box"] })();

async function completedEventIds(): Promise<string[]> {
  const teams = await espnTeams("NBA");
  type R = { events?: { id: string; seasonType?: { type?: number }; competitions?: { status?: { type?: { completed?: boolean } } }[] }[] };
  const ids = new Set<string>();
  await pool(teams, 8, async (t) => {
    try {
      const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${NBA}/teams/${t.id}/schedule`, { next: { revalidate: 3 * 3600, tags: ["espn"] } });
      if (!r.ok) return;
      const d = (await r.json()) as R;
      for (const e of d.events ?? []) if (e.competitions?.[0]?.status?.type?.completed) ids.add(e.id);
    } catch { /* skip team */ }
  });
  return [...ids];
}

async function buildLeague(): Promise<BoxGame[]> {
  const ids = await completedEventIds();
  const games = await pool(ids, 12, cachedBox);
  return games.filter((g): g is BoxGame => !!g).sort((a, b) => a.date.localeCompare(b.date));
}

/** Every completed box score this season (compact). */
export const leagueBoxScores = unstable_cache(buildLeague, ["nba-league-box-v2"], { revalidate: 3 * 3600, tags: ["espn-box"] });

const MIN_MINUTES = 20; // "allowed" counts rotation players only, so it compares to a starter's average

export interface DefenseTables {
  /** dvp[teamId][group][stat] = rank, 1 = allows least (toughest) */
  dvp: Record<string, Record<string, Record<string, number>>>;
  /** allowed[teamId][group][stat] = NBA: avg per player-game (20+ min). NFL: position total per game */
  allowed: Record<string, Record<string, Record<string, number>>>;
  teams: number;
}

export function defenseTables(games: BoxGame[]): DefenseTables {
  const sum: Record<string, Record<string, { n: number; s: number[] }>> = {};
  for (const g of games) {
    for (const side of g.t) {
      const def = g.t.find((x) => x !== side)!.tid;
      for (const row of side.p) {
        if (row[3] < MIN_MINUTES) continue;
        const cell = ((sum[def] ??= {})[row[2]] ??= { n: 0, s: DEF_STATS.map(() => 0) });
        cell.n++;
        DEF_STATS.forEach((_, i) => (cell.s[i] += row[4 + i] as number));
      }
    }
  }
  const allowed: DefenseTables["allowed"] = {};
  for (const [tid, byG] of Object.entries(sum)) {
    allowed[tid] = {};
    for (const [grp, c] of Object.entries(byG)) {
      allowed[tid][grp] = Object.fromEntries(DEF_STATS.map((k, i) => [k, c.s[i] / Math.max(1, c.n)]));
    }
  }
  const dvp: DefenseTables["dvp"] = {};
  const tids = Object.keys(allowed);
  for (const grp of posGroupsFor("NBA")) {
    for (const k of DEF_STATS) {
      const ranked = tids.filter((t) => allowed[t][grp]).sort((a, b) => allowed[a][grp][k] - allowed[b][grp][k]);
      ranked.forEach((t, i) => (((dvp[t] ??= {})[grp] ??= {})[k] = i + 1));
    }
  }
  return { dvp, allowed, teams: tids.length };
}

export interface DefenseGameRow {
  date: string;
  athleteId: string;
  name: string;
  teamId: string; // the opposing player's team
  group: PosGroup;
  min?: number; // NBA only
  stats: Record<string, number>;
  /** that player's season average per stat (all games) */
  avg: Record<string, number>;
  eventId?: string; // NFL only
  /** NFL: line and over price before kickoff, by market */
  lines?: Record<string, { line: number; odds: number | null }>;
}

/** Recent games by players of `group` against `defTeamId`, newest first. */
export function teamDefenseRows(games: BoxGame[], defTeamId: string, group: PosGroup, limit = 40): DefenseGameRow[] {
  const tot = new Map<string, { n: number; s: number[] }>();
  for (const g of games) for (const side of g.t) for (const row of side.p) {
    const c = tot.get(row[0]) ?? { n: 0, s: DEF_STATS.map(() => 0) };
    c.n++;
    DEF_STATS.forEach((_, i) => (c.s[i] += row[4 + i] as number));
    tot.set(row[0], c);
  }
  const out: DefenseGameRow[] = [];
  for (let gi = games.length - 1; gi >= 0 && out.length < limit; gi--) {
    const g = games[gi];
    const def = g.t.find((t) => t.tid === defTeamId);
    if (!def) continue;
    const off = g.t.find((t) => t !== def)!;
    for (const row of off.p.filter((r) => r[2] === group && r[3] >= 10).sort((a, b) => b[3] - a[3])) {
      const c = tot.get(row[0])!;
      out.push({
        date: g.date, athleteId: row[0], name: row[1], teamId: off.tid, group, min: row[3],
        stats: Object.fromEntries(DEF_STATS.map((k, i) => [k, row[4 + i] as number])),
        avg: Object.fromEntries(DEF_STATS.map((k, i) => [k, c.s[i] / c.n])),
      });
    }
  }
  return out;
}

export function defenseSupported(sport: Sport) {
  return sport === "NBA" || sport === "NFL";
}

/** Ranks and averages for every team in a sport that has them. */
export async function leagueDefense(sport: Sport): Promise<DefenseTables> {
  return sport === "NFL" ? nflDefenseTables(await nflBoxScores()) : defenseTables(await leagueBoxScores());
}

/** Games by one position group against one team, newest first. */
export async function defenseRows(sport: Sport, team: string, group: PosGroup): Promise<DefenseGameRow[]> {
  return sport === "NFL" ? withLines(nflDefenseRows(await nflBoxScores(), team, group)) : teamDefenseRows(await leagueBoxScores(), team, group);
}
