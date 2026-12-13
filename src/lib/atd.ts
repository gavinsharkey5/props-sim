/** Anytime TD "Yes" bets: their own edge floor and the user's stake table (odds band x edge band). */
export const isAtdYes = (marketKey: string, side: string) => marketKey === "anytime_td" && side === "over";

// rows: odds up to +275, +450, +800, then above; columns: edge under 11%, 11-14.99%, 15%+ (20%+ for the top long-shot cell)
const TABLE: [number, [number, number, number]][] = [
  [275, [20, 25, 30]],
  [450, [15, 20, 25]],
  [800, [10, 15, 20]],
  [Infinity, [7.5, 10, 12.5]],
];

export function atdStake(odds: number, edge: number): number {
  const row = TABLE.find(([max]) => odds <= max)![1];
  const pct = edge * 100;
  if (pct >= 15) return odds > 800 && pct >= 20 ? 15 : row[2];
  return pct >= 11 ? row[1] : row[0];
}

/** Labels for the stake table, for display. */
export const ATD_ODDS_BANDS = ["+100 to +275", "+276 to +450", "+451 to +800", "+801 and up"] as const;
export const ATD_EDGE_BANDS = ["1–10%", "11–14%", "15%+"] as const;
export const ATD_TABLE: { odds: string; stakes: string[] }[] = TABLE.map(([, s], i) => ({
  odds: ATD_ODDS_BANDS[i],
  stakes: s.map((x, j) => (i === 3 && j === 2 ? "$12.50–15" : `$${x % 1 ? x.toFixed(2) : x}`)),
}));
/** Which cell of the stake table a bet falls in: [odds row, edge column]. */
export function atdCell(odds: number, edge: number): [number, number] {
  const row = TABLE.findIndex(([max]) => odds <= max);
  const pct = edge * 100;
  return [row, pct >= 15 ? 2 : pct >= 11 ? 1 : 0];
}
