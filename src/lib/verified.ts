import type { EvalProp } from "./evaluate";

type Bet = Pick<EvalProp, "game" | "player" | "market" | "projection" | "line">;

/** NFL QB rushing yards: Unabated shows a projection but no fair price, so the edge can't be checked. Kept off Plays. */
export const isQbRushYds = (e: Bet): boolean => e.game.sport === "NFL" && e.market.key === "rush_yds" && /^QB/i.test(e.player.pos);

/** Lines Unabated has priced for WR/TE receiving yards ran from 0.29x to 1.15x the projection (Dec 26, 2026). */
export const REC_CHECKED = { from: 0.25, to: 1.2 };

/** Why this line's fair odds have never been checked against Unabated, or null when they have been. */
export function unverified(e: Bet, line = e.line): string | null {
  if (isQbRushYds(e)) return "Unabated has no fair price for QB rushing yards, so this edge can't be checked";
  if (e.game.sport === "NFL" && e.market.key === "rec_yds" && !/^(RB|FB)/i.test(e.player.pos) && e.projection != null && e.projection > 0) {
    if (line <= 0.5) return "Matches Unabated, but receivers like this went over 0.5 yards less often in real games, so this edge is likely too high";
    const x = line / e.projection;
    if (x > REC_CHECKED.to || x < REC_CHECKED.from) return "This line is far from the projection, where our fair odds haven't been checked against Unabated";
  }
  return null;
}
