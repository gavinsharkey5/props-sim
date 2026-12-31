import { BOOK_BY_KEY, SPORTS, type Sport } from "@/lib/types";

/** The most you can bet at a book, in dollars, by sport: { NBA: { fanatics: 10 } }. No entry: no limit. */
export type BetLimits = Partial<Record<Sport, Record<string, number>>>;

export const limitFor = (limits: BetLimits | undefined, sport: Sport, book: string): number | undefined => limits?.[sport]?.[book];

/** A suggested stake, lowered to your limit at that book. `max`: it was lowered. */
export function capStake(amt: number, limits: BetLimits | undefined, sport: Sport, book: string): { amt: number; max: boolean } {
  const top = limitFor(limits, sport, book);
  return top != null && top < amt ? { amt: top, max: true } : { amt, max: false };
}

/** Set one limit; null or 0 takes it off. */
export function withLimit(limits: BetLimits | undefined, sport: Sport, book: string, usd: number | null): BetLimits {
  const mine = { ...limits?.[sport] };
  if (usd != null && usd > 0) mine[book] = usd; else delete mine[book];
  return { ...limits, [sport]: mine };
}

/** Keeps only real sports, real books and sensible amounts. Null when it isn't a list of limits at all. */
export function cleanLimits(raw: unknown): BetLimits | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: BetLimits = {};
  for (const sport of SPORTS) {
    const by = (raw as Record<string, unknown>)[sport];
    if (!by || typeof by !== "object") continue;
    const ok = Object.entries(by).filter(([b, v]) => Object.hasOwn(BOOK_BY_KEY, b) && typeof v === "number" && isFinite(v) && v > 0 && v <= 1e6);
    if (ok.length) out[sport] = Object.fromEntries(ok) as Record<string, number>;
  }
  return out;
}
