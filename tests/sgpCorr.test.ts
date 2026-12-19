import { describe, expect, it } from "vitest";
import { bvn, legCorr, parlayProb, legSign } from "@/lib/sgpCorr";
import { normInv } from "@/lib/dist";
import type { EvalProp } from "@/lib/evaluate";

// seeded Monte Carlo reference
function mc(p: number[], R: number[][], n = 200_000): number {
  let s = 1;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const k = p.length, L = R.map(() => new Array(k).fill(0));
  for (let i = 0; i < k; i++) for (let j = 0; j <= i; j++) {
    let v = R[i][j]; for (let m = 0; m < j; m++) v -= L[i][m] * L[j][m];
    L[i][j] = i === j ? Math.sqrt(v) : v / L[j][j];
  }
  const b = p.map((x) => normInv(x));
  let hit = 0;
  for (let t = 0; t < n; t++) {
    const z = Array.from({ length: k }, gauss);
    let ok = true;
    for (let i = 0; i < k && ok; i++) { let x = 0; for (let j = 0; j <= i; j++) x += L[i][j] * z[j]; ok = x <= b[i]; }
    if (ok) hit++;
  }
  return hit / n;
}

const leg = (id: string, team: string, pos: string, market: string, label: string, p: number, game = "g1") =>
  ({ e: { player: { id, pos }, team: { id: team }, game: { id: game }, market: { key: market } } as unknown as EvalProp, label, p });

describe("same-game correlation", () => {
  it("bivariate normal matches known values", () => {
    expect(bvn(0, 0, 0)).toBeCloseTo(0.25, 6);
    expect(bvn(0, 0, 0.5)).toBeCloseTo(0.25 + Math.asin(0.5) / (2 * Math.PI), 6);
    expect(bvn(0, 0, -0.5)).toBeCloseTo(0.25 + Math.asin(-0.5) / (2 * Math.PI), 6);
  });

  it("QB passing yards and his WR's receiving yards go over together", () => {
    const qb = leg("q", "BUF", "QB", "pass_yds", "o240.5 PASS YDS", 0.5);
    const wr = leg("w", "BUF", "WR", "rec_yds", "o60.5 REC YDS", 0.5);
    expect(legCorr(qb, wr)).toBeGreaterThan(0.2);
    expect(parlayProb([qb, wr])).toBeGreaterThan(0.28);
    // over + under on the same pair moves the other way
    const wrU = { ...wr, label: "u60.5 REC YDS" };
    expect(legSign(wrU)).toBe(-1);
    expect(parlayProb([qb, wrU])).toBeLessThan(0.22);
  });

  it("different games stay independent", () => {
    const a = leg("q", "BUF", "QB", "pass_yds", "o240.5 PASS YDS", 0.55);
    const b = leg("w", "MIA", "WR", "rec_yds", "o60.5 REC YDS", 0.6, "g2");
    expect(parlayProb([a, b])).toBeCloseTo(0.33, 6);
  });

  it("3 and 4 legs match Monte Carlo", () => {
    const p = [0.6, 0.5, 0.45, 0.7];
    const R = [[1, 0.3, 0.2, -0.15], [0.3, 1, 0.25, -0.1], [0.2, 0.25, 1, 0.05], [-0.15, -0.1, 0.05, 1]];
    const legs = [
      leg("q", "BUF", "QB", "pass_yds", "o1", p[0]), leg("w", "BUF", "WR", "rec_yds", "o1", p[1]),
      leg("t", "BUF", "TE", "rec_yds", "o1", p[2]), leg("r", "CHI", "RB", "rush_att", "o1", p[3]),
    ];
    const r = (a: number, b: number) => legCorr(legs[a], legs[b]);
    const Rm = [[1, r(0, 1), r(0, 2), r(0, 3)], [r(1, 0), 1, r(1, 2), r(1, 3)], [r(2, 0), r(2, 1), 1, r(2, 3)], [r(3, 0), r(3, 1), r(3, 2), 1]];
    expect(Math.abs(parlayProb(legs) - mc(p, Rm))).toBeLessThan(0.004);
    expect(Math.abs(parlayProb(legs.slice(0, 3)) - mc(p.slice(0, 3), Rm.slice(0, 3).map((x) => x.slice(0, 3))))).toBeLessThan(0.004);
    void R;
  });
});
