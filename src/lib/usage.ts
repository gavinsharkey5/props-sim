/** A player's NFL snaps and targets game by game, for the Snaps and Targets tabs on his page. No network here. */
import { teamKey } from "./model/parse";
import type { RedZoneSeason } from "./redZone";
import { type SnapRow, type SnapSeason } from "./snapCounts";
import type { TargetSeason } from "./targets";
import type { GameLog } from "./types";

/** The tabs' keys in the player page's address. They aren't markets: nothing to bet on, so no odds or edge. */
export type UsageKind = "snaps" | "targets";
export const usageKind = (key: string | null): UsageKind | null => (key === "snaps" || key === "targets" ? key : null);

/** [count, share of the team's]. Targets and catches (rec) are left out when that game's aren't in yet. */
export type UsageGame = GameLog & { snaps: [number, number]; targets?: [number, number]; rec?: number; rz?: RedZoneTargets; of?: number };
/** The same, counting only throws from the 20-yard line in. `of`: how many the team had, which can be none. */
interface RedZoneTargets { targets: [number, number]; rec: number; of: number }

const THROWN_TO = new Set(["RB", "FB", "WR", "TE"]);
/** Everyone has snaps; only backs, receivers and tight ends get a Targets tab. */
export const usageTabs = (pos: string): { key: UsageKind; label: string }[] =>
  [{ key: "snaps", label: "Snaps" }, ...(THROWN_TO.has(pos) ? [{ key: "targets", label: "Targets" } as const] : [])];

/** His markets with the Snaps and Targets tabs added. Targets goes first for receivers and tight ends, and right before the receiving markets for backs. */
export function withUsageTabs(markets: { key: string; label: string }[], pos: string): { key: string; label: string }[] {
  const [snaps, targets] = usageTabs(pos);
  if (!targets) return [...markets, snaps];
  const rec = pos === "WR" || pos === "TE" ? 0 : markets.findIndex((m) => m.key === "rec" || m.key.startsWith("rec_"));
  const at = rec < 0 ? markets.length : rec;
  return [...markets.slice(0, at), targets, ...markets.slice(at), snaps];
}

/** One season of regular-season games he was active for, oldest first. `days`: each game's date by nflverse's game id. */
export function usageGames(espnId: string, s: SnapSeason, t: TargetSeason | null, days: Record<string, string>, z: RedZoneSeason | null = null): UsageGame[] {
  const ids = new Set(Object.keys(s.players).filter((id) => s.players[id].espn === espnId));
  const rows = s.rows.filter((r) => ids.has(r.id));
  const sum = (k: "off" | "def") => rows.reduce((n, r) => n + r[k], 0);
  const defense = sum("def") > sum("off"); // the side he mostly plays
  const team = new Map<string, number>(), his = new Map<string, { tgt: number; rec: number }>();
  for (const r of t?.rows ?? []) {
    team.set(`${r.game} ${r.team}`, (team.get(`${r.game} ${r.team}`) ?? 0) + r.tgt);
    if (ids.has(r.id)) his.set(r.game, r);
  }
  const redTeam = new Map<string, number>(), red = new Map<string, { tgt: number; rec: number }>();
  // a season saved before catches were added waits for the next load
  const redRows = z?.rows.every((r) => r.rec != null) ? z.rows : null;
  for (const r of redRows ?? []) {
    redTeam.set(`${r.game} ${r.team}`, (redTeam.get(`${r.game} ${r.team}`) ?? 0) + r.tgt);
    if (ids.has(r.id)) red.set(r.game, r);
  }
  const redZone = (r: SnapRow): { rz?: RedZoneTargets } => {
    if (!redRows || !z?.played[r.team]?.includes(r.week)) return {};
    const { tgt, rec } = red.get(r.game) ?? { tgt: 0, rec: 0 }, of = redTeam.get(`${r.game} ${r.team}`) ?? 0;
    return { rz: { targets: [tgt, of ? tgt / of : 0], rec, of } };
  };
  return rows.flatMap((r: SnapRow): UsageGame[] => {
    const date = days[r.game], all = team.get(`${r.game} ${r.team}`), { tgt: n, rec } = his.get(r.game) ?? { tgt: 0, rec: 0 };
    if (!date) return [];
    return [{
      date, season: s.season, oppId: `NFL-${r.opp}`, teamId: `NFL-${r.team}`, home: teamKey(r.game.split("_")[3] ?? "") === r.team, stats: {},
      snaps: defense ? [r.def, r.defPct] : [r.off, r.offPct],
      ...(all && { targets: [n, n / all] as [number, number], rec }),
      ...redZone(r),
    }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/** Games to chart for a tab. A game he dressed for but didn't play in counts for neither. */
export const usageOf = <T extends UsageGame>(games: T[], kind: UsageKind) => games.filter((g) => g.snaps[0] > 0 && g[kind]);
/** His games with only the red zone targets in them. Games not in the red zone data yet are left out. */
export const inRedZone = (games: UsageGame[]): UsageGame[] => games.flatMap((g) => (g.rz ? [{ ...g, ...g.rz }] : []));

/** Average count, or average share. Red zone shares are his total out of the team's, since some games have only one or two throws there. */
export function usageAvg(games: UsageGame[], kind: UsageKind, i: 0 | 1): number | null {
  if (i && games.some((g) => g.of != null)) {
    const of = games.reduce((n, g) => n + (g.of ?? 0), 0);
    return of ? games.reduce((n, g) => n + g[kind]![0], 0) / of : null;
  }
  return games.length ? games.reduce((n, g) => n + g[kind]![i], 0) / games.length : null;
}
