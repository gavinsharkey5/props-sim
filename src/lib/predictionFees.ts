import { americanToDecimal, decimalToAmerican } from "./odds";

/**
 * What a prediction market contract pays. A contract costs its price and pays $1 if it wins; winning contracts settle with no fee.
 * Taker fee = rate x contracts x P x (1-P). Kalshi: 0.07, rounded up to the cent. Polymarket US: 0.11 for app accounts under
 * $10,000 of 30-day volume, rounded to the nearest cent, half to even (docs.polymarket.us/fees, checked 2026-12-27).
 */
export type PredictionMarket = "kalshi" | "polymarket";
export const TAKER_FEE: Record<PredictionMarket, number> = { kalshi: 0.07, polymarket: 0.11 };

/** Fee in cents for one order filled at one price. */
function feeCents(market: PredictionMarket, contracts: number, price: number): number {
  const c = Number((TAKER_FEE[market] * contracts * price * (1 - price) * 100).toFixed(6)); // drops float noise before rounding
  if (market === "kalshi") return Math.ceil(c);
  const lo = Math.floor(c);
  return c - lo === 0.5 ? lo + (lo % 2) : Math.round(c);
}

export interface PredictionPayout { contracts: number; fee: number; cost: number; win: number }

/** The most whole contracts `budget` dollars buys at `price` (0-1) with the fee included. Null when it can't buy one. */
export function predictionPayout(market: PredictionMarket, budget: number, price: number): PredictionPayout | null {
  if (!(budget > 0) || !Number.isFinite(budget) || !(price > 0 && price < 1)) return null;
  const cost = (n: number) => n * price + feeCents(market, n, price) / 100;
  let n = Math.floor(budget / (price + TAKER_FEE[market] * price * (1 - price)) + 1e-9) + 1; // rounding can fit one extra
  while (n > 0 && cost(n) > budget + 1e-9) n--;
  if (n < 1) return null;
  return { contracts: n, fee: feeCents(market, n, price) / 100, cost: cost(n), win: n - cost(n) };
}

/** Contract price typed as 49, 49¢ or 0.49. Returns 0-1. */
export function parseContractPrice(s: string): number | null {
  const t = s.replace(/[¢$\s]/g, "");
  if (!t) return null;
  const n = Number(t);
  const p = n >= 1 ? n / 100 : n;
  return p > 0 && p < 1 ? p : null;
}

/**
 * Exchanges that quote American odds and take dollar amounts.
 * Novig: 0.03 x contracts x P x (1-P) on pregame game markets, twice that live (docs.novig.com/api/concepts/fees, checked 2026-12-27).
 * The amount covers bet and fee. ProphetX: 2% of winnings, nothing on a loss (from reviews; ProphetX's own fee page gives no rate).
 */
export type OddsExchange = "novig" | "prophetx";
export const NOVIG_PREGAME_FEE = 0.03;
export const PROPHETX_COMMISSION = 0.02;

/** Payout for `budget` dollars at decimal odds `dec`. */
export function exchangePayout(ex: OddsExchange, budget: number, dec: number): { fee: number; win: number } | null {
  if (!(budget > 0) || !Number.isFinite(budget) || !(dec > 1)) return null;
  if (ex === "prophetx") {
    const fee = budget * (dec - 1) * PROPHETX_COMMISSION;
    return { fee, win: budget * (dec - 1) - fee };
  }
  const p = 1 / dec;
  const perContract = NOVIG_PREGAME_FEE * p * (1 - p);
  const contracts = budget / (p + perContract); // each pays $1
  return { fee: contracts * perContract, win: contracts - budget };
}

export type PriceFormat = "american" | "percent" | "decimal";

/** Decimal odds from a price typed as American odds (+104), a percent (49) or a decimal: 0.49 is a price, 2.04 is decimal odds. */
export function parsePrice(s: string, fmt: PriceFormat): number | null {
  const t = s.replace(/[%¢$\s]/g, "");
  const n = Number(t);
  if (!t || !Number.isFinite(n)) return null;
  if (fmt === "american") return Math.abs(n) >= 100 ? americanToDecimal(n) : null;
  if (fmt === "percent") return n > 0 && n < 100 ? 100 / n : null;
  return n > 1 ? n : n > 0 && n < 1 ? 1 / n : null;
}

/** The same price written in another format, for switching without retyping. */
export function writePrice(dec: number, fmt: PriceFormat): string {
  if (fmt === "american") return String(Math.round(decimalToAmerican(dec)));
  return fmt === "percent" ? String(Number((100 / dec).toFixed(2))) : String(Number((1 / dec).toFixed(4)));
}
