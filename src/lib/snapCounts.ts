/** NFL snap counts by team and week: position groups, team codes, what each week's cell shows, and season share. No network here. */
import { teamKey } from "./model/parse";

export const FIRST_SEASON = 2013; // the 2012 file has no rows
export const SIDES = ["offense", "defense"] as const;
export type SnapSide = (typeof SIDES)[number];

export type SnapGroup = "QB" | "RB" | "WR" | "TE" | "DL" | "LB" | "CB" | "S" | "DB";
export const SIDE_GROUPS: Record<SnapSide, SnapGroup[]> = { offense: ["QB", "RB", "WR", "TE"], defense: ["DL", "LB", "CB", "S", "DB"] };
/** TWO: plays both sides (snaps). OTHER: a lineman, quarterback or defender who was thrown to (targets). */
export type GroupKey = SnapGroup | "TWO" | "OTHER";
export const GROUP_NAME: Record<GroupKey, string> = {
  QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End",
  DL: "Defensive Line", LB: "Linebacker", CB: "Cornerback", S: "Safety", DB: "Defensive Back", TWO: "Two-Way", OTHER: "Other",
};
const GROUP_OF: Record<string, SnapGroup> = {
  QB: "QB", RB: "RB", HB: "RB", FB: "RB", WR: "WR", TE: "TE",
  DL: "DL", DT: "DL", DE: "DL", NT: "DL", LB: "LB", ILB: "LB", MLB: "LB", OLB: "LB", CB: "CB", S: "S", FS: "S", SS: "S", DB: "DB",
};
const LINE = new Set(["C", "G", "T", "OG", "OT", "OL"]);
const firstPos = (pos: string) => pos.trim().toUpperCase().split("/")[0];

/** Null for linemen, kickers, punters and long snappers. "RB/W" counts as RB. */
export const snapGroup = (pos: string): SnapGroup | null => GROUP_OF[firstPos(pos)] ?? null;
/** The side of the ball a position plays on; null for kickers and unknown positions. */
export function sideOf(pos: string): SnapSide | null {
  const g = snapGroup(pos);
  if (g) return SIDE_GROUPS.offense.includes(g) ? "offense" : "defense";
  return LINE.has(firstPos(pos)) ? "offense" : null;
}

/** One player in one regular-season game. Teams are today's codes (STL and LA are LAR); shares run 0 to 1. */
export interface SnapRow { game: string; week: number; team: string; opp: string; id: string; pos: string; off: number; offPct: number; def: number; defPct: number; st: number; stPct: number }
export interface SnapPlayer { name: string; espn?: string; pos?: string }
export interface SnapSeason {
  season: number;
  updated: string; // when the source last changed
  rows: SnapRow[];
  players: Record<string, SnapPlayer>; // by Pro Football Reference id
  schedule: Record<string, number[]>; // weeks each team has a game
}

type Csv = Record<string, string>;
export const csvNum = (v: string | undefined) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

export const parseSnapRows = (csv: Csv[]): SnapRow[] =>
  csv.filter((r) => r.game_type === "REG" && r.game_id && r.pfr_player_id && csvNum(r.week) > 0).map((r) => ({
    game: r.game_id, week: csvNum(r.week), team: teamKey(r.team), opp: teamKey(r.opponent), id: r.pfr_player_id, pos: (r.position ?? "").trim(),
    off: csvNum(r.offense_snaps), offPct: csvNum(r.offense_pct), def: csvNum(r.defense_snaps), defPct: csvNum(r.defense_pct), st: csvNum(r.st_snaps), stPct: csvNum(r.st_pct),
  }));

/** Weeks each team plays, from nflverse's schedule. */
export function parseSchedule(csv: Csv[], season: number): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const g of csv) {
    if (Number(g.season) !== season || g.game_type !== "REG") continue;
    for (const t of [g.away_team, g.home_team]) (out[teamKey(t)] ??= []).push(csvNum(g.week));
  }
  return out;
}

const count = (r: SnapRow, side: SnapSide) => (side === "offense" ? r.off : r.def);
const share = (r: SnapRow, side: SnapSide) => (side === "offense" ? r.offPct : r.defPct);

/** A team's snaps in one game. The file has no total: use anyone who never left the field, else work it out from whoever played most. */
export function teamSnaps(rows: SnapRow[], side: SnapSide): number {
  let every = 0, top: SnapRow | null = null;
  for (const r of rows) {
    if (share(r, side) === 1) every = Math.max(every, count(r, side));
    if (count(r, side) > (top ? count(top, side) : 0)) top = r;
  }
  if (every) return every;
  return top && share(top, side) > 0 ? Math.round(count(top, side) / share(top, side)) : 0;
}

/** The source's share, unless it can't be right for the snaps (Joe Fagnano, 2026 week 8: 3 of 51 listed as 40%). */
export const trueShare = (snaps: number, listed: number, total: number) => (total > 0 && Math.abs(snaps / total - listed) > 0.02 ? snaps / total : listed);

/** game: has numbers. early: has targets, but not the snap counts that say who else played. off: no game, but not a bye. pending: unplayed, or not in the data yet. */
export type WeekState = "game" | "early" | "bye" | "off" | "pending";
/** Called off and never replayed, so it's in no schedule and would look like a second bye. */
const CANCELED: Record<number, { week: number; teams: string[] }> = { 2022: { week: 17, teams: ["BUF", "CIN"] } };

/** Newest game decides a player's position, since they change week to week. */
export function latestRows(rows: SnapRow[], ids: Set<string>): Map<string, SnapRow> {
  const out = new Map<string, SnapRow>();
  for (const r of rows) if (ids.has(r.id) && r.week >= (out.get(r.id)?.week ?? 0)) out.set(r.id, r);
  return out;
}

export function weekState(season: number, team: string, week: number, hasRows: boolean, plays: number[] | undefined): WeekState {
  if (hasRows) return "game";
  const c = CANCELED[season];
  if (c?.week === week && c.teams.includes(team)) return "off";
  // no schedule for the team: can't call it a bye
  return plays?.length && !plays.includes(week) ? "bye" : "pending";
}

export type Cell = { kind: "played" | "zero"; snaps: number; pct: number } | { kind: "dnp" } | { kind: "bye" } | { kind: "blank" };
/** `at`: his snaps (or targets) and share that week, null when he didn't play. */
export function cellFor(week: WeekState, at: [snaps: number, pct: number] | null): Cell {
  if (week === "bye") return { kind: "bye" };
  if (week === "pending") return { kind: "blank" };
  if (!at) return { kind: week === "early" ? "blank" : "dnp" };
  return { kind: at[0] > 0 ? "played" : "zero", snaps: at[0], pct: at[1] };
}

export interface TeamPlayer { id: string; name: string; espn?: string; weeks: ([number, number] | null)[]; total: number; pct: number | null }
export interface TeamSide { groups: { key: GroupKey; players: TeamPlayer[]; sum?: TeamPlayer /* the group added up */ }[]; snaps: number[] }
export interface TeamSnaps { team: string; season: number; weeks: WeekState[] /* week 1 first */; offense: TeamSide; defense: TeamSide }

const TWO_WAY_MIN = 0.1; // of the snaps in one game, so a trick play doesn't count

/** One team's page. Only snaps played for that team count, even for a traded player. */
export function teamView(s: SnapSeason, team: string): TeamSnaps {
  const last = s.rows.reduce((m, r) => Math.max(m, r.week), 0);
  const mine = s.rows.filter((r) => r.team === team);
  const byWeek = Array.from({ length: last }, () => [] as SnapRow[]);
  for (const r of mine) byWeek[r.week - 1].push(r);
  const weeks = byWeek.map((rows, i) => weekState(s.season, team, i + 1, rows.length > 0, s.schedule[team]));

  const latest = latestRows(s.rows, new Set(mine.map((r) => r.id)));
  const games = new Map<string, SnapRow[]>();
  for (const r of mine) games.set(r.id, [...(games.get(r.id) ?? []), r]);

  const build = (side: SnapSide): TeamSide => {
    const snaps = byWeek.map((rows) => teamSnaps(rows, side));
    const groups = new Map<SnapGroup | "TWO", TeamPlayer[]>();
    for (const [id, rows] of games) {
      const pos = latest.get(id)?.pos || s.players[id]?.pos || "";
      const cells: TeamPlayer["weeks"] = weeks.map(() => null);
      let total = 0, of = 0;
      for (const r of rows) {
        const c = count(r, side), t = snaps[r.week - 1];
        cells[r.week - 1] = [c, trueShare(c, share(r, side), t)];
        total += c; of += t;
      }
      const home = sideOf(pos);
      const key = home === side ? snapGroup(pos) : home && cells.some((c) => c && c[1] >= TWO_WAY_MIN) ? "TWO" : null;
      if (!key) continue;
      const p = s.players[id];
      groups.set(key, [...(groups.get(key) ?? []), { id, name: p?.name ?? id, ...(p?.espn && { espn: p.espn }), weeks: cells, total, pct: of > 0 ? total / of : null }]);
    }
    return {
      snaps,
      groups: [...SIDE_GROUPS[side], "TWO" as const].flatMap((key) => {
        const players = groups.get(key);
        return players ? [{ key, players: players.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)) }] : [];
      }),
    };
  };
  return { team, season: s.season, weeks, offense: build("offense"), defense: build("defense") };
}

const CSV_HEAD = ["season", "week", "game_id", "player", "pfr_player_id", "espn_id", "position", "team", "opponent", "offense_snaps", "offense_pct", "defense_snaps", "defense_pct", "st_snaps", "st_pct"];
export const csvCell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

/** Every team, one line per player per game. Shares are whole percents. */
export function snapsCsv(s: SnapSeason): string {
  const games = new Map<string, SnapRow[]>();
  for (const r of s.rows) { const k = `${r.game} ${r.team}`, g = games.get(k); if (g) g.push(r); else games.set(k, [r]); }
  const totals = new Map([...games].map(([k, rows]) => [k, { offense: teamSnaps(rows, "offense"), defense: teamSnaps(rows, "defense") }]));
  const whole = (x: number) => Math.round(x * 100);
  return [CSV_HEAD, ...s.rows.map((r) => {
    const t = totals.get(`${r.game} ${r.team}`)!, p = s.players[r.id];
    return [s.season, r.week, r.game, p?.name ?? r.id, r.id, p?.espn ?? "", r.pos || p?.pos || "", r.team, r.opp,
      r.off, whole(trueShare(r.off, r.offPct, t.offense)), r.def, whole(trueShare(r.def, r.defPct, t.defense)), r.st, whole(r.stPct)];
  })].map((l) => l.map(csvCell).join(",")).join("\n") + "\n";
}
