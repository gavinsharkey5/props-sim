import { normName, teamAlias } from "./projections";
import type { ProjectionRow } from "@/store/app";
import type { Game, Sport, Team } from "./types";

/** Stats compared between two uploads, with the smallest move worth telling. RotoGrinders nudges almost every number a little each time. */
const NBA: [key: string, label: string, step: number][] = [
  ["min", "MIN", 2], ["pts", "PTS", 1], ["reb", "REB", 0.7], ["ast", "AST", 0.7], ["fg3m", "3PT", 0.4],
];
const FOOTBALL: typeof NBA = [
  ["pass_yds", "Pass Yds", 8], ["pass_td", "Pass TDs", 0.2], ["rush_yds", "Rush Yds", 4], ["rush_att", "Rush Att", 1.5],
  ["rec_yds", "Rec Yds", 4], ["rec", "Recs", 0.5], ["rush_td", "Rush TDs", 0.1], ["rec_td", "Rec TDs", 0.1],
];
/** A player who appears or disappears is only news if he was projected for at least this many steps of something (5 points, 10 minutes, 20 yards). */
const REAL_ROLE = 5;
const STATS_SHOWN = 2;
/** Long enough for any game to end, so a team in the middle of one isn't moved on to its next. */
const GAME_MS = 4 * 3600e3;

export interface StatMove { key: string; label: string; from?: number; to?: number }
export interface PlayerChange { name: string; team: string; kind: "moved" | "in" | "out"; stats: StatMove[]; size: number; playerId?: string | null; /** on the Plays page before and after ("on"), only before ("off") or only after ("new"); see markPlays */ plays?: "on" | "off" | "new" }
export interface GameChange { gameId: string; awayId: string; homeId: string; start: string; players: PlayerChange[]; /** teams the new file leaves out, or has again, as a whole */ teamsOut: string[]; teamsIn: string[] }
export interface ProjectionChanges { /** when the earlier file was uploaded */ since: string; games: GameChange[] }

const value = (r: ProjectionRow | undefined, k: string) => (k === "min" ? r?.minutes : r?.values[k]);
/** Moves are judged on the rounded numbers, so what's shown always matches what counted. */
const round = (key: string, x: number) => { const d = key.endsWith("_td") ? 100 : 10; return Math.round(x * d) / d; };

function comparePlayer(sport: Sport, a: ProjectionRow | undefined, b: ProjectionRow | undefined): PlayerChange | null {
  const r = (b ?? a)!;
  const moves = (sport === "NBA" ? NBA : FOOTBALL).flatMap(([key, label, step]) => {
    const x = value(a, key), y = value(b, key);
    // one file may simply not have the column (the NBA template has no minutes)
    if (a && b && key === "min" && (x == null || y == null)) return [];
    if (x == null && y == null) return [];
    const from = round(key, x ?? 0), to = round(key, y ?? 0);
    return [{ key, label, from: a ? from : undefined, to: b ? to : undefined, size: Math.abs(to - from) / step }];
  }).sort((p, q) => q.size - p.size);
  const size = moves[0]?.size ?? 0;
  const both = !!a && !!b;
  if (size < (both ? 1 : REAL_ROLE) - 1e-9) return null;
  const stats = moves.filter((m) => !both || m.size >= 1 - 1e-9).slice(0, both ? STATS_SHOWN : 1).map(({ key, label, from, to }) => ({ key, label, from, to }));
  return { name: r.name, team: teamAlias(r.team.toUpperCase().trim()), kind: both ? "moved" : b ? "in" : "out", stats, size, playerId: b?.playerId ?? a?.playerId };
}

/**
 * What a new projections file changed from the one before it, game by game, biggest moves first.
 * Only games that haven't started: files drop or freeze players once their game tips.
 */
export function projectionChanges(
  sport: Sport, before: { rows: ProjectionRow[]; createdAt: string }, after: ProjectionRow[],
  slate: { games: Game[]; teams: Record<string, Team> }, now = Date.now(),
  /** looking back at an earlier upload: `now` is when it went up, and games that tipped since still count */ past = false,
): ProjectionChanges {
  const byKey = (rows: ProjectionRow[]) => new Map(rows.map((r) => [`${normName(r.name)}|${teamAlias(r.team.toUpperCase().trim())}`, r]));
  const old = byKey(before.rows), cur = byKey(after);
  const teamsOf = (m: Map<string, ProjectionRow>) => new Set([...m.keys()].map((k) => k.split("|")[1]));
  const oldTeams = teamsOf(old), curTeams = teamsOf(cur);

  // each team's current game, so tomorrow's game isn't credited with tonight's numbers
  const current = new Map<string, Game>();
  for (const g of [...slate.games].filter((x) => (past ? Date.parse(x.start) + GAME_MS > now : x.status !== "final")).sort((a, b) => a.start.localeCompare(b.start)))
    for (const id of [g.awayId, g.homeId]) {
      const abbr = slate.teams[id] && teamAlias(slate.teams[id].abbr.toUpperCase());
      if (abbr && !current.has(abbr)) current.set(abbr, g);
    }
  const games = new Map<string, GameChange>();
  const entry = (team: string) => {
    const g = current.get(team);
    if (!g || (!past && g.status !== "pregame") || Date.parse(g.start) <= now) return null;
    if (!games.has(g.id)) games.set(g.id, { gameId: g.id, awayId: g.awayId, homeId: g.homeId, start: g.start, players: [], teamsOut: [], teamsIn: [] });
    return games.get(g.id)!;
  };

  for (const t of oldTeams) if (!curTeams.has(t)) entry(t)?.teamsOut.push(t);
  for (const t of curTeams) if (!oldTeams.has(t)) entry(t)?.teamsIn.push(t);
  for (const k of new Set([...old.keys(), ...cur.keys()])) {
    const team = k.split("|")[1];
    if (!oldTeams.has(team) || !curTeams.has(team)) continue; // told once for the whole team
    const c = comparePlayer(sport, old.get(k), cur.get(k));
    if (c) entry(team)?.players.push(c);
  }
  const list = [...games.values()].filter((g) => g.players.length || g.teamsOut.length || g.teamsIn.length);
  for (const g of list) g.players.sort((a, b) => b.size - a.size);
  return { since: before.createdAt, games: list.sort((a, b) => a.start.localeCompare(b.start)) };
}

/** The upload this one follows: the latest from the same day, wherever it was made. Yesterday's numbers are for other games. */
export function previousUpload<T extends { sport: Sport; at: string }>(list: T[], sport: Sport, at: string, day: (iso: string) => string): T | undefined {
  return list.filter((x) => x.sport === sport && x.at < at && day(x.at) === day(at)).sort((a, b) => b.at.localeCompare(a.at))[0];
}

/** previousUpload for the files in this browser. Blends and samples aren't uploads. */
export function setBefore<T extends { id: string; sport: Sport; createdAt: string; blend?: unknown; sample?: boolean }>(sets: T[], cur: T, day: (iso: string) => string): T | undefined {
  return previousUpload(sets.filter((s) => s.id !== cur.id && !s.blend && !s.sample).map((s) => ({ sport: s.sport, at: s.createdAt, set: s })), cur.sport, cur.createdAt, day)?.set;
}
