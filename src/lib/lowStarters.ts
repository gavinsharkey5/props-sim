import type { SlateBase } from "./data/provider";
import type { ResolvedProj } from "./projections";
import { sameName, surpriseStarters, type Lineup } from "./paper/lineups";

/** A team whose projections don't know its starting five yet: `names` start (or are expected to) but are projected like bench players. */
export interface LowStarters { confirmed: boolean; names: string[]; team: string }

const etDay = (d: string | number) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
export const lowKey = (gameId: string, team: string) => `${gameId}|${team}`;

/**
 * Game and team (see lowKey) -> starters projected like bench players, by the same rule that holds a team on Paper Trades.
 * Their minutes are too low and their teammates' too high, so edges on that team can be false (DeAndre Jordan, 12/28/2026).
 * Only today's games that haven't started: the lineups are tonight's, and say nothing about the team's next game.
 * Teams the projections don't cover at all are left out: nothing is priced from them.
 */
export function lowStarters(slate: SlateBase, projections: Record<string, ResolvedProj>, lineups: Record<string, Lineup>, now = Date.now()): Record<string, LowStarters> {
  if (slate.sport !== "NBA") return {};
  const rows = Object.entries(projections).flatMap(([id, p]) => {
    const pl = slate.players[id], team = pl && slate.teams[pl.teamId]?.abbr;
    return team ? [{ playerId: id, name: pl.name, team, values: p.values }] : [];
  });
  const covered = new Set(rows.map((r) => r.team));
  const out: Record<string, LowStarters> = {};
  for (const g of slate.games) {
    if (Date.parse(g.start) <= now || etDay(g.start) !== etDay(now)) continue;
    for (const id of [g.homeId, g.awayId]) {
      const team = slate.teams[id]?.abbr, l = team && lineups[team];
      if (!l || !covered.has(team) || l.starters.length !== 5) continue;
      const names = surpriseStarters(rows, team, l.starters);
      if (names.length) out[lowKey(g.id, team)] = { confirmed: l.confirmed, names, team };
    }
  }
  return out;
}

/** "DeAndre Jordan starting, low projection" */
export const lowStarterText = (l: Pick<LowStarters, "confirmed" | "names">) => `${l.names.join(", ")} ${l.confirmed ? "starting" : "expected to start"}, low projection`;

/** What to watch out for on one player's bets: a starter's own numbers are too low, his teammates' too high. */
export function lowStarterTip(l: Pick<LowStarters, "confirmed" | "names">, player: string): string {
  const low = l.names.some((n) => sameName(n, player));
  return low
    ? `${player} is ${l.confirmed ? "starting" : "expected to start"}, but his projection is low. Watch out for his unders.`
    : `${lowStarterText(l)}. ${player} may be projected too high. Watch out for his overs.`;
}
