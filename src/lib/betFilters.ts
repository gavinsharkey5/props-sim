import type { EvalProp, Side } from "./evaluate";
import type { Sport } from "./types";
import { posGroup, type PosGroup } from "./positions";
import { rankRate, recentHit } from "./recent";

/** The bet filters in the Filters menu on Plays, Player Cards, Ladders and Parlays, which share them. Everything off = no filter. */
export interface BetFilters {
  hit?: number; // lowest share of the last 10 games the bet has hit, in %
  side?: Side; // not where the list is all overs, like Ladders
  goodMatchup?: boolean;
  pos?: PosGroup[]; // empty = every position
}

export const NO_BET: BetFilters = {};

/** The defense helps this bet: the same cutoff that turns the Defense number green. */
export const GOOD_MATCHUP = 0.6;

/** Football positions are read the NFL way for college too. */
const groupOf = (sport: Sport, pos: string) => posGroup(sport === "NBA" ? "NBA" : "NFL", pos);
export const positionsFor = (sport: Sport): readonly (readonly [PosGroup, string])[] => (sport === "NBA" ? [["G", "Guard"], ["F", "Forward"], ["C", "Center"]] : [["QB", "QB"], ["RB", "RB"], ["WR", "WR"], ["TE", "TE"]]);
/** Positions picked for this sport. One left over from another sport doesn't count. */
export const positionsOn = (f: BetFilters, sport: Sport): PosGroup[] => (f.pos ?? []).filter((p) => positionsFor(sport).some(([k]) => k === p));

/** How much the matchup favors a side: 0 worst, 1 best, null with no defense rank. */
export const favorFor = (e: Pick<EvalProp, "dvpFavor" | "side">, side: Side): number | null => (e.dvpFavor != null && side !== e.side ? 1 - e.dvpFavor : e.dvpFavor);

/** Whether a bet passes. One with fewer than 5 recent games, or no defense rank, fails the filter that needs it. */
export function passesBet(e: EvalProp, side: Side, line: number, f: BetFilters): boolean {
  if (f.side && side !== f.side) return false;
  if (f.hit && (rankRate(recentHit(e, line, side)) ?? -1) * 100 < f.hit - 1e-6) return false;
  if (f.goodMatchup && (favorFor(e, side) ?? 0) < GOOD_MATCHUP) return false;
  const pos = positionsOn(f, e.game.sport), g = groupOf(e.game.sport, e.player.pos);
  return !pos.length || (g != null && pos.includes(g));
}

/** How many filters are on. `ladders`: Bet Side isn't offered there, so it doesn't count. */
export const countBetFilters = (f: BetFilters, sport: Sport, ladders = false) => (f.hit ? 1 : 0) + (f.side && !ladders ? 1 : 0) + (f.goodMatchup ? 1 : 0) + (positionsOn(f, sport).length ? 1 : 0);
