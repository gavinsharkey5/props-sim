import { SPORTS, type Sport } from "@/lib/types";

/**
 * Suggested size of 1 unit, as a share of the bankroll. Set so a rough losing streak costs about a quarter of it:
 * past main-line bets at 25%+ edge, reshuffled, had a 1-in-20 worst drop of about 36 units in NBA and 50 in NFL.
 * College has no tracked results yet, so it gets the lower one.
 */
export const UNIT_SHARE: Record<Sport, number> = { NBA: 0.0075, NFL: 0.005, CFB: 0.005 };

/** Suggested 1 unit for each sport, in whole dollars, never under $1. */
export const suggestedUnits = (bankroll: number) =>
  Object.fromEntries(SPORTS.map((s) => [s, Math.max(1, Math.round(bankroll * UNIT_SHARE[s]))])) as Record<Sport, number>;

/** "0.75%": what a stake is of the bankroll. */
export const shareOf = (usd: number, bankroll: number) => (bankroll > 0 ? `${+((usd / bankroll) * 100).toFixed(2)}%` : "–");
