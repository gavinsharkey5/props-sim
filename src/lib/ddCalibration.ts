/**
 * Double-double correction fitted to real games (4,493 NBA games, Dec 2026): the simulation ran about a
 * quarter too high for role players (predicted ~10%, actual ~7%) and slightly low for stars (65% vs 69%).
 * Logistic recalibration: logit(p') = 0.05 + 1.14 x logit(p).
 */
export function calibrateDoubleDouble(p: number): number {
  if (!(p > 0) || p >= 1) return p;
  const z = 0.05 + 1.14 * Math.log(p / (1 - p));
  return 1 / (1 + Math.exp(-z));
}
