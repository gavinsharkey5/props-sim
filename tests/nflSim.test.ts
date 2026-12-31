import { describe, expect, it } from "vitest";
import { simulate, summary, rangeTable, yardLines, countLines, noPush, type NflPosition, type NflStat } from "@/lib/nflSim/engine";

// live Unabated runs (spec §2.3)
const CASES: [NflPosition, NflStat, number, number, number, number, number][] = [
  ["QB", "Passing", 22.5, 255, 254.64, 251, 0.172],
  ["WR", "Receiving", 4.1, 59.6, 59.2, 53, 0.144],
  ["TE", "Receiving", 4.5, 45, 44.98, 41, 0.04],
  ["RB", "Rushing", 16, 70, 70.22, 66, 0.16],
  ["RB", "Receiving", 3, 22, 21.85, 18, 0.002],
];

describe("NFL props simulator", () => {
  for (const [pos, stat, c, y, , med, pm] of CASES) {
    it(`${pos} ${stat} ${c}/${y} matches Unabated`, () => {
      const r = simulate({ position: pos, stat, projCount: c, projYards: y, seed: 7, iterations: 200_000 });
      const s = summary(r);
      expect(Math.abs(s.mean - y) / y).toBeLessThan(0.005);
      expect(Math.abs(s.median - med)).toBeLessThanOrEqual(stat === "Passing" ? 4 : 2);
      expect(Math.abs(s.pMilestone - pm)).toBeLessThan(0.025);
    });
  }
  it("half lines sum to 1; whole lines remove pushes", () => {
    const r = simulate({ position: "WR", stat: "Receiving", projCount: 5, projYards: 60, seed: 3 });
    const rows = yardLines(r);
    const half = rows.find((x) => x.line === 55.5)!;
    expect(half.pOver + half.pUnder).toBeCloseTo(1, 10);
    const whole = rows.find((x) => x.line === 55)!;
    expect(whole.pPush).toBeGreaterThan(0);
    const np = noPush(whole);
    expect(np.over + np.under).toBeCloseTo(1, 10);
  });
  it("count odds come from the exact Poisson formula", () => {
    const r = simulate({ position: "WR", stat: "Receiving", projCount: 4, projYards: 50, seed: 1 });
    const row = countLines(r).find((x) => x.line === 4.5)!;
    let under = 0; for (let k = 0; k <= 4; k++) { let f = 1; for (let j = 2; j <= k; j++) f *= j; under += Math.exp(-4) * 4 ** k / f; }
    expect(row.pUnder).toBeCloseTo(under, 9);
  });
  it("rushing allows negative totals with a < 0 bucket", () => {
    const r = simulate({ position: "RB", stat: "Rushing", projCount: 16, projYards: 70, seed: 5 });
    const rt = rangeTable(r);
    expect(rt[0].label).toBe("< 0");
    expect(rt[0].p + rt[1].p).toBeLessThan(0.008);
  });
  it("10,000 games in under 50 ms", () => {
    // the fastest of up to 20 tries: a busy computer can pause any one run, but a slow simulator is slow every time
    let best = Infinity;
    for (let seed = 1; seed <= 20 && best >= 50; seed++) best = Math.min(best, simulate({ position: "QB", stat: "Passing", projCount: 22.5, projYards: 255, seed }).meta.ms);
    expect(best).toBeLessThan(50);
  });
});
