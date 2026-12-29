import type { EvalProp, Side } from "./evaluate";
import type { Filters } from "@/store/app";
import { isCardMarket } from "./markets";

/** Fewest games before a hit rate counts for ranking, so 1 of 1 doesn't top the list. */
const MIN_GAMES = 5;

/** How often a line has hit in the last 10 games. n is 0 for markets with no game history (First TD). */
export const recentHit = (e: Pick<EvalProp, "last10" | "market">, line: number, side: Side) => hitIn(e.last10.map(({ v }) => v), e.market, line, side);
/** The same count over any set of games, such as the last 20 or the ones against today's opponent. */
export function hitIn(values: number[], market: EvalProp["market"], line: number, side: Side): { hits: number; n: number; rate: number | null } {
  if (market.model.type === "none") return { hits: 0, n: 0, rate: null };
  const at = market.binary ? 0.5 : line;
  const n = values.length, hits = values.filter((v) => (side === "over" ? v > at : v < at)).length;
  return { hits, n, rate: n ? hits / n : null };
}
export const hitLabel = (h: { hits: number; n: number }) => (h.n ? `${h.hits}/${h.n}` : "—");
/** The rate used for ranking: null with too few games. */
export const rankRate = (h: { n: number; rate: number | null }) => (h.n >= MIN_GAMES ? h.rate : null);

/** Trends (Plays without projections): main lines that hit in 60%+ of recent games, at a price worth betting. */
export const TREND = { rate: 0.6, minOdds: -200 };
export function isTrend(e: EvalProp): boolean {
  if (e.prop.alt || e.game.status !== "pregame" || !isCardMarket(e.game.sport, e.market.key) || (e.market.binary && e.side === "under")) return false;
  const odds = (e.side === "over" ? e.best.over : e.best.under)?.odds;
  return odds != null && odds >= TREND.minOdds && (rankRate(recentHit(e, e.line, e.side)) ?? 0) >= TREND.rate;
}

/** Ladders without fair odds: rungs above the main line he has cleared in 3 or more of every 10 recent games. */
export const RUNG_RATE = 0.3;
export const isLadderRung = (e: Pick<EvalProp, "last10" | "market">, line: number): boolean => (rankRate(recentHit(e, line, "over")) ?? 0) >= RUNG_RATE;

/** Without fair odds these two filters would hide every prop, so they're ignored. */
export const withoutEdgeFilters = (f: Filters): Filters => (f.minEdge || f.onlyProjected ? { ...f, minEdge: "", onlyProjected: false } : f);
