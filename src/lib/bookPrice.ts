import { TAKER_FEE } from "./predictionFees";
import type { BookPrice } from "./types";

type Side = "over" | "under";

/**
 * Prediction-market taker fees, added to the quoted price so it reflects what you actually pay: rate x P x (1-P) per contract.
 * Same rates as the Calculator. Unabated uses 0.06 for Polymarket; accounts under $10,000 of 30-day volume really pay 0.11.
 */
export const EXCHANGE_FEE: Record<string, number> = TAKER_FEE;

/** Why some prices differ a little from the book's own app. Empty when none of these books adds a fee. */
export function feeNote(books: string[]): string {
  const names = [["kalshi", "Kalshi"], ["polymarket", "Polymarket"]].filter(([k]) => books.includes(k)).map(([, n]) => n);
  return names.length ? `${names.join(" and ")} prices are after fees` : "";
}

/** Exchange prices with less than this behind them can't really be bet, so they never count as a best price. */
export const MIN_MONEY = 10;

/** Dollars available on one side. Null when the book doesn't say (sportsbooks). */
export const moneyOn = (b: Pick<BookPrice, "liquidity" | "overMoney" | "underMoney">, side: Side): number | null => (side === "over" ? b.overMoney : b.underMoney) ?? b.liquidity ?? null;

/** Dollars available, short enough to sit beside a price: "$0.08", "$85", "$1.2k", "$48k". Rounds down, so it never promises more than is there. */
export function shortMoney(m: number): string {
  if (m > 0 && m < 1) return m < 0.01 ? "<$0.01" : `$${(Math.floor(m * 100 + 1e-6) / 100).toFixed(2)}`;
  if (m < 1000) return `$${Math.floor(m)}`;
  return m < 10_000 ? `$${Math.floor(m / 100) / 10}k` : `$${Math.floor(m / 1000)}k`;
}

/** The same without shortening: "$0.08", "$1,290". */
export const fullMoney = (m: number): string => (m < 1 ? shortMoney(m) : `$${Math.floor(m).toLocaleString("en-US")}`);

/**
 * Is there too little money on this side to bet it? Never for Polymarket: its amounts are added after the prices load (see polymarket.ts)
 * and are only shown, so they don't change which price is best.
 */
export function tooThin(b: Pick<BookPrice, "liquidity" | "overMoney" | "underMoney"> & { book?: string }, side: Side, min = MIN_MONEY): boolean {
  if (b.book === "polymarket") return false;
  const m = moneyOn(b, side);
  return m != null && m < min;
}

/** An exchange lists several prices per side: the best one with real money behind it, or just the best when none has any. */
export function betterQuote(cur: { price: number; money?: number } | null, next: { price: number; money?: number }): boolean {
  if (!cur) return true;
  const thin = (q: { money?: number }) => q.money != null && q.money < MIN_MONEY;
  return thin(cur) !== thin(next) ? !thin(next) : next.price > cur.price;
}

const MIN = 60_000;

/** Time since the odds feed last confirmed a price, kept short for phones: "now", "4m", "65m", "2h". Empty when unknown. */
export function priceAge(updated: string | undefined, now: number): string {
  const t = updated ? Date.parse(updated) : NaN;
  if (isNaN(t)) return "";
  const m = Math.max(0, Math.floor((now - t) / MIN));
  return m < 1 ? "now" : m < 100 ? `${m}m` : `${Math.floor(m / 60)}h`;
}

/** Older than it should be: over 15 minutes in the last 4 hours before the game (updates run every 5 or less), over 75 before that (hourly). */
export function isOldPrice(updated: string | undefined, start: string, now: number): boolean {
  const t = updated ? Date.parse(updated) : NaN;
  return !isNaN(t) && now - t > (Date.parse(start) - now <= 240 * MIN ? 15 : 75) * MIN;
}
