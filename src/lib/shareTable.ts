/** Builds a team's week-by-week table of counts and shares (Targets, Red Zone). Snap counts say who played, so 0 isn't mistaken for a missed game. */
import { latestRows, snapGroup, weekState, type GroupKey, type SnapSeason, type TeamPlayer, type TeamSide, type WeekState } from "./snapCounts";

/** One player's count in one week. */
export interface CountRow { id: string; week: number; name: string; pos: string; n: number }

const share = (n: number, of: number) => (of ? Math.min(1, n / of) : 0);

/** `has`: whether each week's numbers are in, week 1 first. */
export function shareWeeks(s: SnapSeason, team: string, has: boolean[]): WeekState[] {
  const counted = new Set(s.rows.filter((r) => r.team === team).map((r) => r.week));
  return has.map((on, i) => {
    const w = weekState(s.season, team, i + 1, on, s.schedule[team]);
    return w === "game" && !counted.has(i + 1) ? "early" : w;
  });
}

/** `totals`: what each share is out of, by week. `everyone`: also list those in `groups` who played but have no count. */
export function shareSide(mine: CountRow[], totals: number[], has: boolean[], s: SnapSeason, team: string, groups: GroupKey[], everyone: boolean): TeamSide {
  const snapped = s.rows.filter((r) => r.team === team && r.week <= totals.length);
  const players = new Map<string, CountRow[]>(), played = new Map<string, number[]>();
  for (const r of mine) players.set(r.id, [...(players.get(r.id) ?? []), r]);
  for (const r of snapped) played.set(r.id, [...(played.get(r.id) ?? []), r.week]);
  const latest = latestRows(s.rows, new Set([...players.keys(), ...played.keys()]));
  const groupOf = (id: string, listed = ""): GroupKey => {
    const pos = snapGroup(latest.get(id)?.pos || s.players[id]?.pos || listed);
    return pos && groups.includes(pos) ? pos : "OTHER";
  };
  if (everyone) for (const r of snapped) if (r.off > 0 && !players.has(r.id) && groupOf(r.id) !== "OTHER") players.set(r.id, []);

  const lists = new Map<GroupKey, TeamPlayer[]>();
  for (const [id, rows] of players) {
    const weeks: TeamPlayer["weeks"] = totals.map(() => null);
    for (const w of played.get(id) ?? []) if (has[w - 1]) weeks[w - 1] = [0, 0];
    for (const r of rows) weeks[r.week - 1] = [r.n, share(r.n, totals[r.week - 1])];
    const total = rows.reduce((n, r) => n + r.n, 0), of = weeks.reduce((n, c, i) => n + (c ? totals[i] : 0), 0);
    const p = s.players[id], key = groupOf(id, rows.at(-1)?.pos);
    lists.set(key, [...(lists.get(key) ?? []), { id, name: p?.name ?? rows[0]?.name ?? id, ...(p?.espn && { espn: p.espn }), weeks, total, pct: of ? share(total, of) : null }]);
  }
  const all = totals.reduce((a, b) => a + b, 0);
  const sum = (key: GroupKey, list: TeamPlayer[]): TeamPlayer => {
    const total = list.reduce((a, p) => a + p.total, 0);
    return {
      id: `sum-${key}`, name: `${key === "OTHER" ? "Other" : key} Totals`, total, pct: all ? share(total, all) : null,
      weeks: totals.map((of, i) => { const n = list.reduce((a, p) => a + (p.weeks[i]?.[0] ?? 0), 0); return has[i] ? [n, share(n, of)] : null; }),
    };
  };
  return {
    snaps: totals,
    groups: groups.flatMap((key) => {
      const list = lists.get(key);
      return list ? [{ key, players: list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)), sum: sum(key, list) }] : [];
    }),
  };
}
