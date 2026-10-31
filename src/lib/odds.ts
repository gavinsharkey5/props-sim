/** Odds math: conversions, no-vig, edge (Unabated formula), Kelly. All odds are American unless noted. */

export function americanToProb(odds: number): number {
  return odds > 0 ? 100 / (odds + 100) : -odds / (-odds + 100);
}

export function americanToDecimal(odds: number): number {
  return odds > 0 ? odds / 100 + 1 : 100 / -odds + 1;
}

export function decimalToAmerican(dec: number): number {
  if (dec >= 2) return (dec - 1) * 100;
  return -100 / (dec - 1);
}

/** Fair American odds from a true probability. p >= 0.5 -> negative, p < 0.5 -> positive. */
export function probToAmerican(p: number): number {
  const q = Math.min(Math.max(p, 1e-6), 1 - 1e-6);
  return q >= 0.5 ? (-100 * q) / (1 - q) : (100 * (1 - q)) / q;
}

/**
 * Edge (EV of a $1 bet) at a book price, given fair odds:
 * =((IF(fair>0,(100/(fair+100)),(-fair/(-fair+100))))*(IF(book>0,(book/100)+1,(100/-book)+1)))-1
 */
export function edgeFromOdds(bookOdds: number, fairOdds: number): number {
  return americanToProb(fairOdds) * americanToDecimal(bookOdds) - 1;
}

export function edgeFromProb(bookOdds: number, p: number): number {
  return p * americanToDecimal(bookOdds) - 1;
}

/** Remove the vig from a two-way market (multiplicative method). Returns [pOver, pUnder]. */
export function noVig(over: number, under: number): [number, number] {
  const a = americanToProb(over);
  const b = americanToProb(under);
  return [a / (a + b), b / (a + b)];
}

/** Full-Kelly fraction of bankroll; 0 if no edge. */
export function kellyFraction(bookOdds: number, p: number): number {
  const b = americanToDecimal(bookOdds) - 1;
  const f = (b * p - (1 - p)) / b;
  return Math.max(0, f);
}

export type OddsFormat = "american" | "decimal" | "implied";

export function formatOdds(odds: number | null | undefined, fmt: OddsFormat = "american"): string {
  if (odds == null || !isFinite(odds)) return "—";
  if (fmt === "decimal") return americanToDecimal(odds).toFixed(2);
  if (fmt === "implied") return (americanToProb(odds) * 100).toFixed(1) + "%";
  const r = Math.round(odds);
  return r > 0 ? `+${r}` : `${r}`;
}

export function formatPct(x: number | null | undefined, digits = 1): string {
  if (x == null || !isFinite(x)) return "—";
  return `${x > 0 ? "+" : ""}${(x * 100).toFixed(digits)}%`;
}
