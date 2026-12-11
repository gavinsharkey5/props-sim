import { describe, it, expect } from "vitest";
import { edgeFromOdds, probToAmerican, noVig, kellyFraction } from "../src/lib/odds";
import { buildModel, noPushProbs, DEFAULT_SIM_SETTINGS } from "../src/lib/sim";
import { MARKET_BY_KEY } from "../src/lib/markets";
import { gammaP } from "../src/lib/dist";

describe("edge", () => {
  it("book +170 vs fair +138 = 13.45%", () => {
    expect(edgeFromOdds(170, 138) * 100).toBeCloseTo(13.45, 2);
  });
  it("no edge at fair price", () => {
    expect(edgeFromOdds(-150, -150)).toBeCloseTo(0, 9);
  });
});

describe("fair odds", () => {
  it("p >= .5 negative, p < .5 positive", () => {
    expect(probToAmerican(0.6)).toBeCloseTo(-150, 6);
    expect(probToAmerican(0.4)).toBeCloseTo(150, 6);
  });
  it("no-vig sums to 1", () => {
    const [a, b] = noVig(-110, -110);
    expect(a).toBeCloseTo(0.5);
    expect(a + b).toBeCloseTo(1);
  });
  it("kelly zero without edge", () => {
    expect(kellyFraction(-110, 0.5)).toBe(0);
    expect(kellyFraction(100, 0.55)).toBeCloseTo(0.1, 6);
  });
});

describe("simulator", () => {
  it("25.5 pts projection vs 24.5 line -> over > 50%, negative fair price", () => {
    const m = buildModel("NBA", MARKET_BY_KEY.pts, { pts: 25.5 }, {}, DEFAULT_SIM_SETTINGS)!;
    const p = noPushProbs(m.at(24.5));
    expect(p.over).toBeGreaterThan(0.5);
    expect(probToAmerican(p.over)).toBeLessThan(0);
  });
  it("whole-number line has push probability", () => {
    const m = buildModel("NBA", MARKET_BY_KEY.reb, { reb: 8 }, {}, DEFAULT_SIM_SETTINGS)!;
    const p = m.at(8);
    expect(p.push).toBeGreaterThan(0.05);
    expect(p.over + p.under + p.push).toBeCloseTo(1, 6);
    expect(m.at(7.5).push).toBe(0);
  });
  it("poisson anytime TD", () => {
    const m = buildModel("NFL", MARKET_BY_KEY.anytime_td, { rush_td: 0.5, rec_td: 0.2 }, {}, DEFAULT_SIM_SETTINGS)!;
    expect(m.at(0.5).over).toBeCloseTo(1 - Math.exp(-0.7), 6);
  });
  it("combo MC: PRA mean ≈ sum of components", () => {
    const m = buildModel("NBA", MARKET_BY_KEY.pra, { pts: 24, reb: 8, ast: 6 }, {}, DEFAULT_SIM_SETTINGS)!;
    expect(m.mean).toBeGreaterThan(36.5);
    expect(m.mean).toBeLessThan(39.5);
    const p = m.at(38.5);
    expect(p.over).toBeGreaterThan(0.35);
    expect(p.over).toBeLessThan(0.6);
  });
  it("gamma yardage", () => {
    const m = buildModel("NFL", MARKET_BY_KEY.rec_yds, { rec_yds: 70 }, {}, DEFAULT_SIM_SETTINGS)!;
    // right-skewed: median below mean, so P(over the mean) < 50%
    expect(m.at(69.5).over).toBeLessThan(0.5);
    expect(m.at(49.5).over).toBeGreaterThan(0.6);
    const h = m.hist();
    const mean = h.reduce((a, b) => a + b.x * b.p, 0);
    expect(mean).toBeGreaterThan(67);
    expect(mean).toBeLessThan(73);
  });
});

describe("gamma cdf", () => {
  it("matches exponential when a=1", () => {
    expect(gammaP(1, 2)).toBeCloseTo(1 - Math.exp(-2), 8);
    expect(gammaP(5, 3)).toBeCloseTo(0.184736, 5);
  });
});

// Fair over-probabilities Unabated showed for the user's projections (Dec 11 2026, SAS @ BOS).
describe("matches Unabated fair odds", () => {
  const am = (a: number) => (a > 0 ? 100 / (a + 100) : -a / (-a + 100));
  const cases: [string, number, number, number][] = [
    ["pts", 15.3, 14.5, -109], ["pts", 15.3, 16.5, 154], ["pts", 24.48, 24.5, 111], ["pts", 10.67, 9.5, -126],
    ["pts", 5.82, 4.5, -146], ["pts", 11.1, 11.5, 130], ["pts", 18.78, 17.5, -121],
    ["fg3m", 1.56, 1.5, 125], ["fg3m", 1.56, 2.5, 364], ["fg3m", 0.54, 0.5, 164], ["fg3m", 2.82, 3.5, 220],
    ["reb", 7.39, 7.5, 130], ["reb", 12.92, 11.5, -137], ["reb", 2.23, 3.5, 379], ["reb", 4.89, 3.5, -198],
    ["ast", 7.36, 5.5, -265], ["ast", 5.85, 6.5, 171], ["ast", 2.61, 3.5, 272],
    ["blk", 2.98, 3.5, 189], ["blk", 0.99, 0.5, -145], ["stl", 0.94, 1.5, 312], ["stl", 1.74, 1.5, -103],
  ];
  for (const [stat, mean, line, fair] of cases) {
    it(`${stat} ${mean} vs ${line} ≈ ${fair}`, () => {
      const m = buildModel("NBA", MARKET_BY_KEY[stat], { [stat]: mean }, {}, DEFAULT_SIM_SETTINGS)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(0.03);
    });
  }
  // combos: [market, component projections, line, Unabated fair over]
  const combos: [string, Record<string, number>, number, number][] = [
    ["pra", { pts: 14.97, reb: 4.89, ast: 3.77 }, 24.5, 133], ["pra", { pts: 29.4, reb: 12.92, ast: 2.7 }, 46.5, 136],
    ["pr", { pts: 5.82, reb: 7.64 }, 9.5, -244], ["pr", { pts: 24.48, reb: 8.13 }, 33.5, 128],
    ["pa", { pts: 24.48, ast: 5.85 }, 34.5, 236], ["pa", { pts: 10.67, ast: 1.55 }, 10.5, -148],
    ["ra", { reb: 5.41, ast: 7.36 }, 11.5, -140], ["ra", { reb: 3.4, ast: 4.5 }, 9.5, 240],
  ];
  for (const [mk, means, line, fair] of combos) {
    it(`${mk} ${JSON.stringify(means)} vs ${line} ≈ ${fair}`, () => {
      const m = buildModel("NBA", MARKET_BY_KEY[mk], means, {}, DEFAULT_SIM_SETTINGS)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(0.03);
    });
  }
});
