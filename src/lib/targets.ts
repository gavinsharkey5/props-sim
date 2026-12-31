/** NFL targets by team and week. Snap counts say who played, so a game without a target isn't mistaken for a missed one. No network here. */
import { teamKey } from "./model/parse";
import { shareSide, shareWeeks } from "./shareTable";
import { csvCell, csvNum, type GroupKey, type SnapSeason, type TeamSide, type WeekState } from "./snapCounts";

/** One player in one regular-season game he was thrown to in. */
export interface TargetRow { game: string; week: number; team: string; opp: string; id: string; name: string; pos: string; tgt: number; rec: number; yds: number }
/** `pass`: each team's passing yards by "game team". Seasons saved before it was added don't have it. */
export interface TargetSeason { season: number; updated: string; rows: TargetRow[]; pass?: Record<string, number> }
export interface TeamTargets { team: string; season: number; weeks: WeekState[]; targets: TeamSide }

const GROUPS: GroupKey[] = ["RB", "WR", "TE", "OTHER"];

/** `pfr`: nflverse's player id to Pro Football Reference's, which the snap counts use. */
export const parseTargets = (csv: Record<string, string>[], pfr: Map<string, string>): TargetRow[] =>
  csv.filter((r) => r.season_type === "REG" && r.player_id && csvNum(r.week) > 0 && csvNum(r.targets) > 0).map((r) => ({
    game: r.game_id, week: csvNum(r.week), team: teamKey(r.team), opp: teamKey(r.opponent_team), id: pfr.get(r.player_id) ?? r.player_id,
    name: r.player_display_name, pos: r.position ?? "", tgt: csvNum(r.targets), rec: csvNum(r.receptions), yds: csvNum(r.receiving_yards),
  }));

/** Each team's passing yards by game, sacks not taken off. Counted from the passers: adding up targeted receivers misses yards after a lateral. */
export function parsePassYds(csv: Record<string, string>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of csv) if (r.season_type === "REG" && csvNum(r.attempts) > 0) {
    const k = `${r.game_id} ${teamKey(r.team)}`;
    out[k] = (out[k] ?? 0) + csvNum(r.passing_yards);
  }
  return out;
}

/** One team's page: its backs, receivers and tight ends who played, and anyone else with a target. Only targets for that team count for a traded player. */
export function targetView(t: TargetSeason, s: SnapSeason, team: string): TeamTargets {
  const mine = t.rows.filter((r) => r.team === team);
  const totals = Array.from({ length: t.rows.reduce((m, r) => Math.max(m, r.week), 0) }, () => 0);
  for (const r of mine) totals[r.week - 1] += r.tgt;
  const has = totals.map((n) => n > 0);
  return { team, season: t.season, weeks: shareWeeks(s, team, has), targets: shareSide(mine.map((r) => ({ ...r, n: r.tgt })), totals, has, s, team, GROUPS, true) };
}

const HEAD = ["season", "week", "game_id", "player", "pfr_player_id", "espn_id", "position", "team", "opponent", "targets", "target_pct", "receptions", "receiving_yards"];

/** Every team, one line per player per game with a target. Shares are percents with one decimal. */
export function targetsCsv(t: TargetSeason, s: SnapSeason): string {
  const totals = new Map<string, number>();
  for (const r of t.rows) totals.set(`${r.week} ${r.team}`, (totals.get(`${r.week} ${r.team}`) ?? 0) + r.tgt);
  return [HEAD, ...t.rows.map((r) => {
    const p = s.players[r.id];
    return [t.season, r.week, r.game, p?.name ?? r.name, p ? r.id : "", p?.espn ?? "", r.pos, r.team, r.opp, r.tgt, Math.round((r.tgt / totals.get(`${r.week} ${r.team}`)!) * 1000) / 10, r.rec, r.yds];
  })].map((l) => l.map(csvCell).join(",")).join("\n") + "\n";
}
