/** A player's NFL snaps and targets game by game, for the Snaps and Targets tabs on his page. No network here. */
import { teamKey } from "./model/parse";
import { type SnapRow, type SnapSeason } from "./snapCounts";
import type { TargetSeason } from "./targets";
import type { GameLog } from "./types";

/** The tabs' keys in the player page's address. They aren't markets: nothing to bet on, so no odds or edge. */
export type UsageKind = "snaps" | "targets";
export const usageKind = (key: string | null): UsageKind | null => (key === "snaps" || key === "targets" ? key : null);

/** [count, share of the team's]. Targets and catches (rec) are left out when that game's aren't in yet. */
export type UsageGame = GameLog & { snaps: [number, number]; targets?: [number, number]; rec?: number };

const THROWN_TO = new Set(["RB", "FB", "WR", "TE"]);
/** Everyone has snaps; only backs, receivers and tight ends get a Targets tab. */
export const usageTabs = (pos: string): { key: UsageKind; label: string }[] =>
  [{ key: "snaps", label: "Snaps" }, ...(THROWN_TO.has(pos) ? [{ key: "targets", label: "Targets" } as const] : [])];

/** One season of regular-season games he was active for, oldest first. `days`: each game's date by nflverse's game id. */
export function usageGames(espnId: string, s: SnapSeason, t: TargetSeason | null, days: Record<string, string>): UsageGame[] {
  const ids = new Set(Object.keys(s.players).filter((id) => s.players[id].espn === espnId));
  const rows = s.rows.filter((r) => ids.has(r.id));
  const sum = (k: "off" | "def") => rows.reduce((n, r) => n + r[k], 0);
  const defense = sum("def") > sum("off"); // the side he mostly plays
  const team = new Map<string, number>(), his = new Map<string, { tgt: number; rec: number }>();
  for (const r of t?.rows ?? []) {
    team.set(`${r.game} ${r.team}`, (team.get(`${r.game} ${r.team}`) ?? 0) + r.tgt);
    if (ids.has(r.id)) his.set(r.game, r);
  }
  return rows.flatMap((r: SnapRow): UsageGame[] => {
    const date = days[r.game], all = team.get(`${r.game} ${r.team}`), { tgt: n, rec } = his.get(r.game) ?? { tgt: 0, rec: 0 };
    if (!date) return [];
    return [{
      date, season: s.season, oppId: `NFL-${r.opp}`, teamId: `NFL-${r.team}`, home: teamKey(r.game.split("_")[3] ?? "") === r.team, stats: {},
      snaps: defense ? [r.def, r.defPct] : [r.off, r.offPct],
      ...(all && { targets: [n, n / all] as [number, number], rec }),
    }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/** Games to chart for a tab. A game he dressed for but didn't play in counts for neither. */
export const usageOf = <T extends UsageGame>(games: T[], kind: UsageKind) => games.filter((g) => g.snaps[0] > 0 && g[kind]);
export const usageAvg = (games: UsageGame[], kind: UsageKind, i: 0 | 1) => (games.length ? games.reduce((n, g) => n + g[kind]![i], 0) / games.length : null);
