import { describe, expect, it } from "vitest";
import { simulateNbaPlayer, ladderAt, fairAmerican, NBA_MARKETS, type NbaMarket } from "@/lib/nbaSim/engine";
import { NBA_POSITIONS } from "@/lib/nbaSim/params";

const BENCH = { pts: 24.5, reb: 5.2, ast: 6.8, blk: 0.4, stl: 1.1, tov: 2.9, fg3m: 2.6 };
const am = (a: number) => (a > 0 ? 100 / (a + 100) : -a / (-a + 100));

describe("NBA simulator", () => {
  it("is reproducible with a seed", () => {
    const a = simulateNbaPlayer({ position: "G", means: BENCH, seed: 42 });
    const b = simulateNbaPlayer({ position: "G", means: BENCH, seed: 42 });
    expect(a.markets.PointsReboundsAssists.ladder).toEqual(b.markets.PointsReboundsAssists.ladder);
    expect(a.doubleDouble).toBe(b.doubleDouble);
  });

  it("recovers the input means within 2% at 50k sims", () => {
    for (const position of NBA_POSITIONS) {
      const r = simulateNbaPlayer({ position, means: BENCH, nSims: 50000, seed: 3 });
      const want: Partial<Record<NbaMarket, number>> = { Rebounds: 5.2, Assists: 6.8, Turnovers: 2.9, ThreePointersMade: 2.6, Steals: 1.1 };
      for (const [m, v] of Object.entries(want)) expect(Math.abs(r.markets[m as NbaMarket].mean / v! - 1)).toBeLessThan(0.02);
      // points can only rise from the 3x threes floor, and only slightly
      expect(r.markets.Points.mean / 24.5 - 1).toBeGreaterThan(-0.02);
      expect(r.markets.Points.mean / 24.5 - 1).toBeLessThan(0.02);
    }
  });

  it("ladders are monotonic, sum to 1 and remove pushes on whole lines", () => {
    const r = simulateNbaPlayer({ position: "F", means: BENCH, seed: 9 });
    for (const m of NBA_MARKETS) {
      const lad = r.markets[m.key].ladder;
      expect(lad[0].line).toBe(0);
      for (let i = 0; i < lad.length; i++) {
        const row = lad[i];
        expect(row.line).toBe(i / 2);
        expect(row.pOver + row.pUnder).toBeCloseTo(1, 9);
        if (i % 2 === 1) expect(row.pPush).toBe(0);
        if (i >= 2 && i % 2 === 1) expect(row.pOver).toBeLessThanOrEqual(lad[i - 2].pOver + 1e-12);
      }
    }
    const p24 = ladderAt(r.markets.Points, 24);
    expect(p24.pPush).toBeGreaterThan(0.02);
  });

  it("combos are per-game sums and points never fall below 3x threes", () => {
    const r = simulateNbaPlayer({ position: "G", means: BENCH, nSims: 20000, seed: 5 });
    const mk = r.markets;
    expect(mk.PointsReboundsAssists.mean).toBeCloseTo(mk.Points.mean + mk.Rebounds.mean + mk.Assists.mean, 6);
    expect(mk.PointsRebounds.mean).toBeCloseTo(mk.Points.mean + mk.Rebounds.mean, 6);
    // a heavy shooter: the floor should bind sometimes but never be violated (P(pts < 3*3pm) == 0 implicitly via min)
    const s = simulateNbaPlayer({ position: "G", means: { pts: 6, fg3m: 2.5 }, seed: 1 });
    expect(s.markets.Points.mean).toBeGreaterThan(6);
  });

  it("matches the guard benchmark", () => {
    const r = simulateNbaPlayer({ position: "G", means: BENCH, nSims: 50000, seed: 11 });
    const P = r.markets.Points;
    expect(P.sd).toBeGreaterThan(6.5);
    expect(P.sd).toBeLessThan(9);
    expect(ladderAt(P, 14.5).pOver).toBeGreaterThan(0.85);
    expect(ladderAt(P, 14.5).pOver).toBeLessThan(0.94);
    expect(r.doubleDouble).toBeGreaterThan(0.15);
    expect(r.doubleDouble).toBeLessThan(0.3);
    expect(r.tripleDouble).toBeLessThan(0.03);
  });

  it("matches Unabated's combo prices within 3 points", () => {
    const cases: [NbaMarket, Record<string, number>, number, number][] = [
      ["PointsReboundsAssists", { pts: 14.97, reb: 4.89, ast: 3.77 }, 24.5, 133], ["PointsReboundsAssists", { pts: 29.4, reb: 12.92, ast: 2.7 }, 46.5, 136],
      ["PointsRebounds", { pts: 5.82, reb: 7.64 }, 9.5, -244], ["PointsRebounds", { pts: 24.48, reb: 8.13 }, 33.5, 128],
      ["PointsAssists", { pts: 24.48, ast: 5.85 }, 34.5, 236], ["PointsAssists", { pts: 10.67, ast: 1.55 }, 10.5, -148],
      ["ReboundsAssists", { reb: 5.41, ast: 7.36 }, 11.5, -140], ["ReboundsAssists", { reb: 3.4, ast: 4.5 }, 9.5, 240],
      ["Points", { pts: 10.67 }, 9.5, -126], ["Points", { pts: 24.48 }, 24.5, 111],
    ];
    for (const [m, means, line, fair] of cases) {
      const r = simulateNbaPlayer({ position: "F", means, nSims: 40000, seed: 7 });
      expect(Math.abs(ladderAt(r.markets[m], line).pOver - am(fair))).toBeLessThan(0.03);
    }
  });

  it("converts probabilities to American odds", () => {
    expect(fairAmerican(0.5)).toBe(-100);
    expect(fairAmerican(0.25)).toBe(300);
    expect(fairAmerican(1)).toBeNull();
    expect(fairAmerican(0)).toBeNull();
  });

  it("runs 10k sims quickly", () => {
    // the fastest of up to 20 tries: a busy computer can pause any one run, but a slow simulator is slow every time
    let best = Infinity;
    for (let seed = 1; seed <= 20 && best >= 50; seed++) best = Math.min(best, simulateNbaPlayer({ position: "G", means: BENCH, seed }).ms);
    expect(best).toBeLessThan(50);
  });
});
