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
