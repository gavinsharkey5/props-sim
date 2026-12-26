/**
 * Defense vs position (NFL) from ESPN box scores.
 *
 * For each defense, position and stat: everything that position did against the defense, added up,
 * divided by the defense's games. Rank 1 = allows least. (The NBA averages per player instead; that
 * would count a backup's 2 carries the same as a starter's 20.)
 */
import { unstable_cache } from "next/cache";
import { posGroup, posGroupsFor, type PosGroup } from "../positions";
import { espnRoster, espnTeams, fixAbbr, pool } from "./espn";
import type { DefenseGameRow, DefenseTables } from "./defense";

/** Stats read from the box score. `pass_long` isn't in it. */
const BOX_STATS = ["pass_yds", "pass_td", "pass_att", "pass_cmp", "pass_int", "rush_yds", "rush_att", "rush_td", "rush_long", "rec", "rec_yds", "rec_td", "rec_long", "tgt"] as const;
/** Every ranked stat: the box score's plus total touchdowns (rushing + receiving). */
export const NFL_DEF_STATS = [...BOX_STATS, "td"] as const;
/** Longest plays: the position's best in each game, averaged over games. */
const LONGEST = new Set<string>(["rush_long", "rec_long"]);

/** One player's line in a game: [athleteId, name, ...BOX_STATS]. Position isn't in ESPN's NFL box score. */
type RawRow = [string, string, ...number[]];
export interface NflRawGame { id: string; date: string; t: { tid: string; p: RawRow[] }[] }

interface NflRow { id: string; name: string; group: PosGroup; stats: Record<string, number> }
export interface NflBoxGame { id: string; date: string; t: { tid: string; p: NflRow[] }[] }

const NFL = "football/nfl";
const teamId = (abbr: string) => `NFL-${fixAbbr("NFL", abbr)}`;
const num = (v: string | undefined) => { const x = parseFloat(v ?? ""); return isFinite(x) ? x : 0; };

/** ESPN gives UTC; a night game belongs to the day it was played in the US. */
export const easternDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
};

/** Box score block -> its column key -> our stat. Blocks matter: "interceptions" is also a defensive block. */
const COLUMNS: Record<string, Record<string, string>> = {
  passing: { passingYards: "pass_yds", passingTouchdowns: "pass_td", interceptions: "pass_int" },
  rushing: { rushingAttempts: "rush_att", rushingYards: "rush_yds", rushingTouchdowns: "rush_td", longRushing: "rush_long" },
  receiving: { receptions: "rec", receivingYards: "rec_yds", receivingTouchdowns: "rec_td", longReception: "rec_long", receivingTargets: "tgt" },
};

export interface NflSummary {
  header?: { competitions?: { date: string }[] };
  boxscore?: { players?: { team: { abbreviation: string }; statistics: { name: string; keys?: string[]; athletes?: { athlete: { id: string; displayName: string }; stats?: string[] }[] }[] }[] };
}

export function parseNflBox(eventId: string, d: NflSummary): NflRawGame | null {
  const teams = d.boxscore?.players ?? [];
  const date = easternDate(d.header?.competitions?.[0]?.date ?? "");
  if (teams.length !== 2 || !date) return null;
  return {
    id: eventId, date,
    t: teams.map((t) => {
      const byId = new Map<string, { name: string; s: Record<string, number> }>();
      for (const block of t.statistics) {
        const cols = COLUMNS[block.name];
        if (!cols) continue;
        for (const a of block.athletes ?? []) {
          if (!a.stats?.length) continue;
          const row = byId.get(a.athlete.id) ?? { name: a.athlete.displayName, s: {} };
          byId.set(a.athlete.id, row);
          (block.keys ?? []).forEach((k, i) => {
            if (cols[k]) row.s[cols[k]] = num(a.stats![i]);
            else if (k === "completions/passingAttempts") {
              const [cmp, att] = (a.stats![i] ?? "").split("/");
              row.s.pass_cmp = num(cmp);
              row.s.pass_att = num(att);
            }
          });
        }
      }
      return { tid: teamId(t.team.abbreviation), p: [...byId].map(([id, r]): RawRow => [id, r.name, ...BOX_STATS.map((k) => r.s[k] ?? 0)]) };
    }),
  };
}

/** Adds each player's position group; players who aren't a QB, RB, WR or TE are left out. */
export function withPositions(games: NflRawGame[], pos: Record<string, string>): NflBoxGame[] {
  return games.map((g) => ({
    ...g,
    t: g.t.map((side) => ({
      tid: side.tid,
      p: side.p.flatMap(([id, name, ...v]): NflRow[] => {
        const group = posGroup("NFL", pos[id] ?? "");
        if (!group) return [];
        const stats: Record<string, number> = Object.fromEntries(BOX_STATS.map((k, i) => [k, v[i]]));
        stats.td = stats.rush_td + stats.rec_td;
        return [{ id, name, group, stats }];
      }),
    })),
  }));
}

export function nflDefenseTables(games: NflBoxGame[]): DefenseTables {
  const groups = posGroupsFor("NFL");
  const played: Record<string, number> = {};
  const allowed: DefenseTables["allowed"] = {};
  for (const g of games) {
    for (const side of g.t) {
      const def = g.t.find((x) => x !== side)!.tid;
      played[def] = (played[def] ?? 0) + 1;
      const table = (allowed[def] ??= Object.fromEntries(groups.map((grp) => [grp, Object.fromEntries(NFL_DEF_STATS.map((k) => [k, 0]))])));
      for (const grp of groups) {
        const rows = side.p.filter((r) => r.group === grp);
        if (!rows.length) continue;
        for (const k of NFL_DEF_STATS) {
          const vals = rows.map((r) => r.stats[k]);
          table[grp][k] += LONGEST.has(k) ? Math.max(...vals) : vals.reduce((a, b) => a + b, 0);
        }
      }
    }
  }
  const tids = Object.keys(allowed);
  const dvp: DefenseTables["dvp"] = Object.fromEntries(tids.map((t) => [t, Object.fromEntries(groups.map((grp) => [grp, {}]))]));
  for (const grp of groups) {
    for (const k of NFL_DEF_STATS) {
      for (const t of tids) allowed[t][grp][k] /= played[t];
      // tied defenses share the better rank
      for (const t of tids) dvp[t][grp][k] = 1 + tids.filter((o) => allowed[o][grp][k] < allowed[t][grp][k]).length;
    }
  }
  return { dvp, allowed, teams: tids.length };
}

/** Every game this season by players of `group` against `defTeamId`, newest first (biggest workload first within a game). */
export function nflDefenseRows(games: NflBoxGame[], defTeamId: string, group: PosGroup): DefenseGameRow[] {
  const tot = new Map<string, { n: number; s: Record<string, number> }>();
  for (const g of games) for (const side of g.t) for (const r of side.p) {
    const c = tot.get(r.id) ?? { n: 0, s: {} };
    c.n++;
    for (const k of NFL_DEF_STATS) c.s[k] = (c.s[k] ?? 0) + r.stats[k];
    tot.set(r.id, c);
  }
  const work = (r: NflRow) => r.stats.pass_att + r.stats.rush_att + r.stats.tgt;
  return games
    .filter((g) => g.t.some((t) => t.tid === defTeamId))
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((g) => {
      const off = g.t.find((t) => t.tid !== defTeamId)!;
      return off.p.filter((r) => r.group === group).sort((a, b) => work(b) - work(a)).map((r) => {
        const c = tot.get(r.id)!;
        return {
          eventId: g.id, date: g.date, athleteId: r.id, name: r.name, teamId: off.tid, group, stats: r.stats,
          avg: Object.fromEntries(NFL_DEF_STATS.map((k) => [k, c.s[k] / c.n])),
        };
      });
    });
}

// ---------- fetching ----------

/** Throws on failure, so a bad download is retried next time instead of being cached. */
async function fetchNflBox(eventId: string): Promise<NflRawGame> {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${NFL}/summary?event=${eventId}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  const g = parseNflBox(eventId, (await r.json()) as NflSummary);
  if (!g) throw new Error("no box score");
  return g;
}
const cachedNflBox = (eventId: string) => unstable_cache(() => fetchNflBox(eventId), ["nfl-box-v1", eventId], { revalidate: 30 * 86400, tags: ["espn-box"] })().catch(() => null);

async function fetchPosition(athleteId: string): Promise<string> {
  const r = await fetch(`https://site.web.api.espn.com/apis/common/v3/sports/${NFL}/athletes/${athleteId}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  const d = (await r.json()) as { athlete?: { position?: { abbreviation?: string } } };
  return d.athlete?.position?.abbreviation ?? "";
}
const cachedPosition = (id: string) => unstable_cache(() => fetchPosition(id), ["nfl-pos-v1", id], { revalidate: 90 * 86400, tags: ["espn-box"] })().catch(() => "");

export async function completedNflEvents(teamIds: string[]): Promise<string[]> {
  type R = { events?: { id: string; competitions?: { status?: { type?: { completed?: boolean } } }[] }[] };
  const ids = new Set<string>();
  await pool(teamIds, 8, async (id) => {
    // seasontype=2: keep the regular season once the playoffs start
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${NFL}/teams/${id}/schedule?seasontype=2`, { next: { revalidate: 3 * 3600, tags: ["espn"] } }).catch(() => null);
    if (!r?.ok) return; // the opponent's schedule has the same games
    for (const e of ((await r.json()) as R).events ?? []) if (e.competitions?.[0]?.status?.type?.completed) ids.add(e.id);
  });
  return [...ids];
}

async function buildNflLeague(): Promise<{ games: NflRawGame[]; pos: Record<string, string> }> {
  const teams = await espnTeams("NFL");
  const ids = await completedNflEvents(teams.map((t) => t.id));
  const games = (await pool(ids, 12, cachedNflBox)).filter((g): g is NflRawGame => !!g);
  // too many gaps would skew the ranks for hours: fail, and the next try only downloads what's missing
  if (!ids.length || games.length < ids.length * 0.98) throw new Error(`NFL box scores: ${games.length} of ${ids.length}`);
  const roster = new Map((await pool(teams, 8, (t) => espnRoster("NFL", t.id))).flat().map((a) => [a.id, a.pos]));
  const pos: Record<string, string> = {};
  const played = [...new Set(games.flatMap((g) => g.t.flatMap((t) => t.p.map((r) => r[0]))))];
  // players no longer on a roster are looked up one by one
  await pool(played, 8, async (id) => { pos[id] = roster.get(id) ?? (await cachedPosition(id)); });
  return { games: games.sort((a, b) => a.date.localeCompare(b.date)), pos };
}
// cached in its compact form: Next won't cache an entry over 2 MB
const cachedNflLeague = unstable_cache(buildNflLeague, ["nfl-league-box-v1"], { revalidate: 3 * 3600, tags: ["espn-box"] });

/** Every completed regular-season box score, with positions. */
export async function nflBoxScores(): Promise<NflBoxGame[]> {
  const { games, pos } = await cachedNflLeague();
  return withPositions(games, pos);
}
