/** NFL targets by team and week. Snap counts say who played, so a game without a target isn't mistaken for a missed one. No network here. */
import { teamKey } from "./model/parse";
import { csvCell, csvNum, latestRows, snapGroup, weekState, type GroupKey, type SnapSeason, type TeamPlayer, type TeamSide, type WeekState } from "./snapCounts";

/** One player in one regular-season game he was thrown to in. */
export interface TargetRow { game: string; week: number; team: string; opp: string; id: string; name: string; pos: string; tgt: number; rec: number; yds: number }
export interface TargetSeason { season: number; updated: string; rows: TargetRow[] }
export interface TeamTargets { team: string; season: number; weeks: WeekState[]; targets: TeamSide }

const GROUPS: GroupKey[] = ["RB", "WR", "TE", "OTHER"];

/** `pfr`: nflverse's player id to Pro Football Reference's, which the snap counts use. */
export const parseTargets = (csv: Record<string, string>[], pfr: Map<string, string>): TargetRow[] =>
  csv.filter((r) => r.season_type === "REG" && r.player_id && csvNum(r.week) > 0 && csvNum(r.targets) > 0).map((r) => ({
    game: r.game_id, week: csvNum(r.week), team: teamKey(r.team), opp: teamKey(r.opponent_team), id: pfr.get(r.player_id) ?? r.player_id,
    name: r.player_display_name, pos: r.position ?? "", tgt: csvNum(r.targets), rec: csvNum(r.receptions), yds: csvNum(r.receiving_yards),
  }));

/** One team's page: its backs, receivers and tight ends who played, and anyone else with a target. Only targets for that team count for a traded player. */
export function targetView(t: TargetSeason, s: SnapSeason, team: string): TeamTargets {
  const last = t.rows.reduce((m, r) => Math.max(m, r.week), 0);
  const mine = t.rows.filter((r) => r.team === team);
  const snapped = s.rows.filter((r) => r.team === team && r.week <= last);
  const totals = Array.from({ length: last }, () => 0);
  for (const r of mine) totals[r.week - 1] += r.tgt;
  const counted = new Set(snapped.map((r) => r.week));
  const weeks = totals.map((n, i) => {
    const w = weekState(t.season, team, i + 1, n > 0, s.schedule[team]);
    return w === "game" && !counted.has(i + 1) ? "early" : w;
  });

  const players = new Map<string, TargetRow[]>();
  for (const r of mine) players.set(r.id, [...(players.get(r.id) ?? []), r]);
  const played = new Map<string, number[]>();
  for (const r of snapped) played.set(r.id, [...(played.get(r.id) ?? []), r.week]);
  const latest = latestRows(s.rows, new Set([...players.keys(), ...snapped.map((r) => r.id)]));
  const groupOf = (id: string, listed = ""): GroupKey => {
    const pos = snapGroup(latest.get(id)?.pos || s.players[id]?.pos || listed);
    return pos && GROUPS.includes(pos) ? pos : "OTHER";
  };

  for (const r of snapped) if (r.off > 0 && !players.has(r.id) && groupOf(r.id) !== "OTHER") players.set(r.id, []); // played, never thrown to

  const groups = new Map<GroupKey, TeamPlayer[]>();
  for (const [id, rows] of players) {
    const cells: TeamPlayer["weeks"] = weeks.map(() => null);
    for (const w of played.get(id) ?? []) if (totals[w - 1]) cells[w - 1] = [0, 0];
    for (const r of rows) cells[r.week - 1] = [r.tgt, r.tgt / totals[r.week - 1]];
    const total = rows.reduce((n, r) => n + r.tgt, 0), of = cells.reduce((n, c, i) => n + (c ? totals[i] : 0), 0);
    const p = s.players[id], key = groupOf(id, rows.at(-1)?.pos);
    groups.set(key, [...(groups.get(key) ?? []), { id, name: p?.name ?? rows[0]?.name ?? id, ...(p?.espn && { espn: p.espn }), weeks: cells, total, pct: of ? total / of : null }]);
  }
  const all = totals.reduce((a, b) => a + b, 0);
  const sum = (key: GroupKey, list: TeamPlayer[]): TeamPlayer => {
    const byWeek = totals.map((n, i) => (n ? list.reduce((a, p) => a + (p.weeks[i]?.[0] ?? 0), 0) : null)), total = list.reduce((a, p) => a + p.total, 0);
    return { id: `sum-${key}`, name: `${key === "OTHER" ? "Other" : key} Totals`, weeks: byWeek.map((n, i) => (n == null ? null : [n, n / totals[i]])), total, pct: all ? total / all : null };
  };
  return {
    team, season: t.season, weeks,
    targets: {
      snaps: totals,
      groups: GROUPS.flatMap((key) => {
        const list = groups.get(key);
        return list ? [{ key, players: list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)), sum: sum(key, list) }] : [];
      }),
    },
  };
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
