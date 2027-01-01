import { describe, it, expect } from "vitest";
import { edgeFromOdds, probToAmerican, noVig, kellyFraction } from "../src/lib/odds";
import { buildModel, noPushProbs, DEFAULT_SIM_SETTINGS, posDisp } from "../src/lib/sim";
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
  // Rebounds, Dec 16 2026 screenshot: [position, projection, line, Unabated fair over] — priced by position group
  const reb: [string, number, number, number][] = [
    ["F", 2.66, 2.5, 122], ["F", 2.66, 3.5, 246], ["F", 4.52, 4.5, 126], ["F", 4.52, 5.5, 217], ["G", 2.88, 2.5, -104], ["G", 2.88, 3.5, 205],
    ["G", 2.96, 3.5, 192], ["C", 7.03, 6.5, 101], ["C", 7.03, 7.5, 152], ["F", 7.27, 6.5, -117], ["F", 7.27, 5.5, -192], ["PG", 2.45, 1.5, -181],
    ["PG", 2.45, 2.5, 137], ["SG", 4.19, 3.5, -129], ["SG", 4.19, 4.5, 149], ["C", 5.86, 5.5, 108], ["C", 5.86, 4.5, -150], ["C", 8, 7.5, -101],
    ["C", 8, 6.5, -156], ["G", 1.84, 1.5, -101], ["SF", 4.81, 4.5, 107], ["SF", 4.81, 5.5, 183],
  ];
  for (const [pos, mean, line, fair] of reb) {
    it(`reb ${pos} ${mean} vs ${line} ≈ ${fair} (Dec 16, tight)`, () => {
      const m = buildModel("NBA", MARKET_BY_KEY.reb, { reb: mean }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(0.008);
    });
  }
  // Unabated audit, Dec 15-16 2026 screenshots: market -> [position, projection (combo = sum), line, Unabated fair P(over)]
  const audit: Record<string, [string, number, number, number][]> = {
    ast: [["G", 3.8, 3.5, 0.5169], ["G", 3.8, 4.5, 0.3344], ["G", 3.72, 3.5, 0.5000], ["G", 3.72, 2.5, 0.7006], ["F", 2.73, 1.5, 0.7361], ["F", 2.73, 2.5, 0.5000], ["C", 0.74, 1.5, 0.1748], ["C", 0.74, 0.5, 0.5025], ["F", 0.98, 1.5, 0.2571], ["G", 4.57, 5.5, 0.3145], ["G", 4.57, 4.5, 0.4762], ["G", 1.95, 1.5, 0.5633], ["C", 2.05, 1.5, 0.5902], ["F", 2.27, 1.5, 0.6441], ["F", 2.27, 2.5, 0.3922], ["G", 2.58, 1.5, 0.7093], ["G", 2.58, 2.5, 0.4673], ["F", 2.7, 3.5, 0.2899], ["F", 2.7, 2.5, 0.4950], ["G", 5.5, 5.5, 0.4651]],
    pts: [["C", 15.84, 14.5, 0.5595], ["C", 15.84, 12.5, 0.6894], ["C", 15.84, 13.5, 0.6255], ["G", 12.32, 9.5, 0.6743], ["G", 12.32, 8.5, 0.7429], ["G", 15.03, 14.5, 0.5050], ["G", 15.03, 16.5, 0.3788], ["G", 15.03, 15.5, 0.4405], ["F", 11.84, 14.5, 0.2890], ["F", 11.84, 12.5, 0.4202], ["F", 11.84, 13.5, 0.3509], ["F", 16.25, 14.5, 0.5816], ["F", 16.25, 13.5, 0.6441], ["G", 7.99, 9.5, 0.3333], ["G", 7.99, 8.5, 0.4149], ["G", 23.17, 24.5, 0.4082], ["G", 23.17, 23.5, 0.4587], ["F", 5.63, 4.5, 0.5726], ["F", 5.63, 5.5, 0.4630], ["C", 8.09, 9.5, 0.3413], ["C", 8.09, 7.5, 0.5146], ["C", 8.09, 8.5, 0.4237], ["G", 12.24, 14.5, 0.3155], ["G", 12.24, 12.5, 0.4484], ["G", 17.78, 19.5, 0.3731], ["G", 17.78, 17.5, 0.4902], ["G", 17.78, 18.5, 0.4310], ["G", 11.74, 9.5, 0.6350], ["G", 11.74, 11.5, 0.4831], ["F", 14.36, 14.5, 0.4587], ["F", 14.36, 13.5, 0.5261]],
    fg3m: [["G", 1.98, 1.5, 0.5595], ["F", 1.16, 1.5, 0.3175], ["G", 1.84, 1.5, 0.5283], ["G", 1.84, 2.5, 0.2833], ["G", 2, 2.5, 0.3226], ["G", 1.46, 1.5, 0.4132], ["F", 3.56, 2.5, 0.6732], ["F", 3.56, 3.5, 0.4695], ["F", 1.59, 1.5, 0.4566], ["G", 1.06, 0.5, 0.6139], ["G", 1.06, 1.5, 0.2825], ["G", 2.11, 1.5, 0.5918]],
    blk: [["G", 1.36, 0.5, 0.7207], ["G", 1.36, 1.5, 0.3861], ["G", 0.24, 0.5, 0.2070], ["C", 1.53, 1.5, 0.4367], ["F", 0.5, 0.5, 0.3745], ["G", 0.21, 1.5, 0.0235], ["F", 0.74, 1.5, 0.1764], ["G", 0.73, 1.5, 0.1715]],
    stl: [["G", 1.97, 1.5, 0.5745], ["G", 0.75, 0.5, 0.5050], ["C", 0.48, 0.5, 0.3817], ["F", 1, 0.5, 0.6109], ["F", 1, 1.5, 0.2639], ["G", 1.07, 1.5, 0.2882], ["G", 1.07, 0.5, 0.6364], ["G", 1.06, 0.5, 0.6310], ["G", 1.06, 1.5, 0.2849], ["G", 0.88, 0.5, 0.5614], ["G", 0.88, 1.5, 0.2222], ["F", 0.95, 0.5, 0.5918], ["G", 1.26, 1.5, 0.3546], ["F", 0.64, 1.5, 0.1416], ["G", 1.34, 1.5, 0.3817], ["F", 0.69, 1.5, 0.1524]],
    pa: [["G", 16.04, 12.5, 0.7033], ["G", 16.04, 11.5, 0.7630], ["G", 16.04, 14.5, 0.5726], ["C", 17.89, 15.5, 0.6212], ["C", 17.89, 14.5, 0.6835], ["F", 18.98, 16.5, 0.6212], ["F", 18.98, 19.5, 0.4405], ["F", 12.82, 14.5, 0.3509], ["F", 12.82, 13.5, 0.4184], ["G", 16.04, 16.5, 0.4405], ["G", 16.04, 17.5, 0.3774], ["G", 16.04, 19.5, 0.2674], ["G", 20.47, 21.5, 0.4149], ["G", 20.47, 24.5, 0.2639], ["G", 10.57, 11.5, 0.3906], ["G", 10.57, 9.5, 0.5516], ["G", 27.74, 29.5, 0.3937], ["G", 27.74, 28.5, 0.4405], ["C", 8.83, 9.5, 0.4032], ["C", 8.83, 10.5, 0.3247], ["F", 7.9, 7.5, 0.4950], ["F", 7.9, 6.5, 0.5918], ["F", 7.9, 9.5, 0.3185]],
    pr: [["G", 16.21, 12.5, 0.6960], ["F", 16.48, 18.5, 0.3521], ["F", 16.48, 19.5, 0.3012], ["C", 24.4, 20.5, 0.6610], ["C", 24.4, 21.5, 0.6124], ["F", 19.11, 16.5, 0.6198], ["F", 19.11, 17.5, 0.5633], ["G", 12.47, 13.5, 0.3937], ["G", 18.76, 20.5, 0.3745], ["G", 18.76, 19.5, 0.4292], ["G", 26.26, 27.5, 0.4167], ["G", 21.33, 21.5, 0.4630], ["G", 21.33, 22.5, 0.4098], ["G", 16.38, 16.5, 0.4608], ["C", 15.33, 15.5, 0.4484], ["F", 20.36, 20.5, 0.4608], ["G", 19.86, 19.5, 0.4878], ["G", 19.86, 18.5, 0.5413], ["F", 10.03, 9.5, 0.4926]],
    pra: [["G", 19.93, 14.5, 0.7753], ["G", 19.93, 16.5, 0.6700], ["G", 19.93, 15.5, 0.7245], ["C", 26.45, 24.5, 0.5633], ["C", 26.45, 22.5, 0.6587], ["C", 26.45, 23.5, 0.6109], ["C", 26.45, 21.5, 0.7050], ["F", 17.46, 19.5, 0.3509], ["G", 20.18, 19.5, 0.5098], ["G", 20.18, 20.5, 0.4545], ["G", 20.18, 21.5, 0.3984], ["G", 20.18, 24.5, 0.2532], ["F", 21.84, 19.5, 0.6016], ["F", 21.84, 18.5, 0.6552], ["G", 15.05, 14.5, 0.5025], ["G", 15.05, 16.5, 0.3759], ["G", 24.2, 24.5, 0.4566], ["G", 24.2, 25.5, 0.4065], ["C", 16.07, 14.5, 0.5516], ["C", 16.07, 16.5, 0.4329], ["G", 30.83, 34.5, 0.3185], ["G", 30.83, 32.5, 0.4016], ["F", 23.06, 24.5, 0.3984], ["F", 23.06, 23.5, 0.4484], ["G", 23.28, 24.5, 0.4098], ["G", 23.28, 23.5, 0.4608], ["F", 12.3, 9.5, 0.6610], ["F", 12.3, 11.5, 0.5146], ["F", 12.3, 14.5, 0.3165], ["G", 25.36, 24.5, 0.5169], ["G", 25.36, 25.5, 0.4651], ["G", 25.36, 26.5, 0.4167], ["G", 25.36, 29.5, 0.2849], ["G", 31.28, 33.5, 0.3774], ["F", 18.68, 16.5, 0.5984], ["F", 18.68, 17.5, 0.5392], ["F", 18.68, 14.5, 0.7135], ["G", 32.82, 34.5, 0.4049], ["G", 32.82, 36.5, 0.3236], ["G", 13.01, 14.5, 0.3663], ["G", 13.36, 11.5, 0.5984], ["G", 13.36, 12.5, 0.5261], ["G", 13.36, 14.5, 0.3876]],
    ra: [["F", 5.62, 6.5, 0.3425], ["G", 7.61, 6.5, 0.5816], ["G", 7.61, 5.5, 0.6988], ["G", 7.94, 8.5, 0.3968], ["G", 7.94, 9.5, 0.2976], ["C", 7.98, 8.5, 0.3984], ["G", 7.66, 7.5, 0.4762], ["G", 7.66, 6.5, 0.5935], ["F", 8.7, 8.5, 0.4762], ["F", 8.7, 9.5, 0.3774], ["C", 10.61, 9.5, 0.5495], ["G", 7.06, 7.5, 0.4049], ["G", 7.06, 6.5, 0.5261], ["F", 5.59, 4.5, 0.5885], ["G", 5.5, 5.5, 0.4464], ["G", 5.5, 6.5, 0.3268], ["G", 13.62, 13.5, 0.4762], ["G", 13.62, 12.5, 0.5614], ["G", 9.17, 8.5, 0.5327], ["G", 9.17, 9.5, 0.4255], ["F", 6.67, 6.5, 0.4695]],
  };
  const comp: Record<string, string[]> = { pts: ["pts"], ast: ["ast"], fg3m: ["fg3m"], blk: ["blk"], stl: ["stl"], pa: ["pts", "ast"], pr: ["pts", "reb"], pra: ["pts", "reb", "ast"], ra: ["reb", "ast"] };
  const tol: Record<string, number> = { stl: 0.02, fg3m: 0.012, blk: 0.01 };
  for (const [mk, rows] of Object.entries(audit)) {
    for (const [pos, mean, line, pOver] of rows) {
      it(`audit ${mk} ${pos} ${mean} vs ${line} ≈ ${pOver}`, () => {
        const means = Object.fromEntries(comp[mk].map((k, i) => [k, i === 0 ? mean : 0]));
        const m = buildModel("NBA", MARKET_BY_KEY[mk], means, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
        expect(Math.abs(noPushProbs(m.at(line)).over - pOver)).toBeLessThan(tol[mk] ?? 0.008);
      });
    }
  }
  for (const [mk, means, line, fair] of combos) {
    it(`${mk} ${JSON.stringify(means)} vs ${line} ≈ ${fair}`, () => {
      const m = buildModel("NBA", MARKET_BY_KEY[mk], means, {}, DEFAULT_SIM_SETTINGS)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(0.03);
    });
  }
});

// Fair over-probabilities Unabated showed for the user's NFL projections (Dec 12 2026 screenshots).
describe("matches Unabated NFL fair odds", () => {
  const am = (a: number) => (a > 0 ? 100 / (a + 100) : -a / (-a + 100));
  const cases: [string, number, number, number, number][] = [
    // [market, projection, line, Unabated fair over, tolerance]
    ["pass_yds", 224.2, 199.5, -223, 0.03], ["pass_yds", 278.7, 255.5, -194, 0.03], ["pass_yds", 222.7, 231.5, 156, 0.03], ["pass_yds", 239.9, 249.5, 163, 0.03],
    ["rush_yds", 42, 29.5, -194, 0.025], ["rush_yds", 10.3, 14.5, 285, 0.025], ["rush_yds", 106.8, 89.5, -170, 0.025], ["rush_yds", 19.7, 13.5, -127, 0.025],
    ["rec_yds", 51.7, 33.5, -223, 0.045], ["rec_yds", 13.6, 9.5, 104, 0.045], ["rec_yds", 5.7, 9.5, 335, 0.045], ["rec_yds", 32.7, 21.5, -170, 0.045],
    ["rush_att", 10.4, 8.5, -245, 0.01], ["rush_att", 19.3, 19.5, 114, 0.01], ["rush_att", 4.1, 4.5, 156, 0.01],
    ["rec", 2.4, 1.5, -224, 0.01], ["rec", 4.5, 3.5, -192, 0.01], ["rec", 0.6, 1.5, 720, 0.01],
    ["pass_cmp", 21.1, 18.5, -203, 0.015], ["pass_cmp", 18.2, 20.5, 223, 0.015], ["pass_cmp", 20.8, 20.5, 100, 0.015],
  ];
  const stat: Record<string, string> = { pass_yds: "pass_yds", rush_yds: "rush_yds", rec_yds: "rec_yds", rush_att: "rush_att", rec: "rec", pass_cmp: "pass_cmp" };
  for (const [mk, mean, line, fair, tol] of cases) {
    it(`${mk} ${mean} vs ${line} ≈ ${fair}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY[mk], { [stat[mk]]: mean }, {}, DEFAULT_SIM_SETTINGS)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(tol);
    });
  }
  // receiving yards with a receptions projection: [yards, receptions, line, Unabated fair over]
  const recYds: [number, number, number, number, string][] = [
    [5.7, 0.6, 9.5, 335, "WR"], [5.7, 0.6, 11.5, 426, "WR"], [51.7, 4.3, 29.5, -300, "WR"], [6.4, 0.8, 9.5, 285, "RB"], [6.4, 0.8, 5.5, 178, "RB"],
    [6.6, 0.7, 5.5, 186, "RB"], [13.6, 1.2, 9.5, 104, "TE"], [32.7, 3.8, 19.5, -203, "TE"], [10.1, 0.7, 12.5, 223, "WR"],
  ];
  for (const [yds, rec, line, fair, pos] of recYds) {
    it(`rec_yds ${pos} ${yds} (${rec} rec) vs ${line} ≈ ${fair}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.rec_yds, { rec_yds: yds, rec }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(0.02);
    });
  }
  // passing yards with a completions projection (simulator method): [yards, completions, line, Unabated fair over]
  const passYds: [number, number, number, number, number][] = [
    [224, 20.1, 199.5, -223, 0.01], [224, 20.1, 201.5, -203, 0.01], [224, 20.1, 200.5, -213, 0.01],
    [217.8, 20.8, 199.5, -178, 0.01], [217.8, 20.8, 208.5, -127, 0.01], [217.8, 20.8, 202.5, -156, 0.01], [217.8, 20.8, 205.5, -138, 0.012],
    [224.2, 20.1, 199.5, -223, 0.01], [222.7, 18.2, 231.5, 156, 0.015], [278.7, 21.5, 255.5, -194, 0.025],
  ];
  for (const [yds, cmp, line, fair, tol] of passYds) {
    it(`pass_yds ${yds} (${cmp} cmp) vs ${line} ≈ ${fair}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.pass_yds, { pass_yds: yds, pass_cmp: cmp }, {}, DEFAULT_SIM_SETTINGS)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(tol);
      expect(Math.abs(m.mean - yds)).toBeLessThan(0.5);
    });
  }
  // Dec 13 2026 screenshots (DEN @ NYJ): receiving / rushing yards, receptions, rush attempts
  // Unabated fair over odds from the Dec 13 2026 screenshots (DEN @ NYJ)
  const REC_YDS: [string, number, number, number, number][] = [ // pos, yds, rec, line, fair
    ["WR",47.3,3.8,39.5,-117],["WR",47.3,3.8,37.5,-133],["WR",47.3,3.8,34.5,-163],["WR",47.3,3.8,36.5,-144],["WR",47.3,3.8,35.5,-150],
    ["WR",42.8,3.2,29.5,-178],["WR",42.8,3.2,33.5,-133],["WR",42.8,3.2,32.5,-138],["WR",42.8,3.2,30.5,-163],
    ["RB",9.4,1.3,9.5,178],["RB",9.4,1.3,6.5,122],["RB",9.4,1.3,7.5,138],["RB",9.4,1.3,10.5,194],
    ["RB",21.3,2.6,14.5,-127],["RB",21.3,2.6,19.5,122],["RB",21.3,2.6,16.5,-104],["RB",21.3,2.6,15.5,-117],
    ["WR",37.4,2.7,29.5,-117],["WR",37.4,2.7,28.5,-127],["WR",37.4,2.7,26.5,-144],["WR",37.4,2.7,25.5,-156],
  ];
  const REC: [number, number, number][] = [[3.8,3.5,-111],[3.2,2.5,-163],[2.5,2.5,119],[2.5,1.5,-248],[4.9,4.5,-118]];
  const RUSH_ATT: [number, number, number][] = [[2.7,3.5,250],[4.7,4.5,-102],[4.7,3.5,-223],[11.5,10.5,-149],[11.5,11.5,108],[11.8,11.5,-106],[11.8,14.5,376],[17.2,17.5,120]];
  const RUSH_YDS: [string, number, number, number, number][] = [ // pos, yds, att, line, fair
    ["RB",50.6,11.5,39.5,-156],["RB",50.6,11.5,41.5,-133],["RB",50.6,11.5,42.5,-127],["RB",50.6,11.5,40.5,-144],
    ["RB",18,4.7,14.5,104],["RB",18,4.7,19.5,186],["RB",18,4.7,16.5,133],["RB",18,4.7,15.5,117],
    ["RB",49.5,11.8,49.5,138],["RB",49.5,11.8,48.5,127],["RB",49.5,11.8,46.5,117],["RB",49.5,11.8,47.5,122],["RB",49.5,11.8,45.5,108],
    ["RB",73,17.2,69.5,108],["RB",73,17.2,68.5,104],["RB",73,17.2,71.5,117],["RB",73,17.2,65.5,-113],
    // Dec 17 screenshot (SF @ LAC)
    ["RB",13,3.5,4.5,-245],["RB",13,3.5,5.5,-194],["RB",13,3.5,9.5,100],
    ["RB",29.1,6.7,29.5,150],["RB",29.1,6.7,30.5,163],["RB",29.1,6.7,32.5,194],["RB",29.1,6.7,33.5,213],["RB",29.1,6.7,34.5,223],
    ["RB",66,16.6,59.5,-108],["RB",66,16.6,49.5,-203],["RB",66,16.6,54.5,-150],["RB",66,16.6,55.5,-138],
    ["RB",68.1,15.3,64.5,104],["RB",68.1,15.3,59.5,-127],["RB",68.1,15.3,61.5,-113],["RB",68.1,15.3,63.5,100],["RB",68.1,15.3,62.5,-108],["RB",68.1,15.3,60.5,-117],
  ];
  for (const [pos, y, r, l, f] of REC_YDS)
    it(`rec_yds ${pos} ${y} (${r} rec) vs ${l} ≈ ${f}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.rec_yds, { rec_yds: y, rec: r }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(noPushProbs(m.at(l)).over - am(f))).toBeLessThan(0.02);
    });
  // Dec 17 2026 Unabated export (SF @ LAC): receiving yards [pos, yds, rec, line, fair over]
  const REC_DEC17: [string, number, number, number, number][] = [
    ["TE",8.6,1.0,9.5,203],["TE",8.6,1.0,7.5,156],["TE",8.6,1.0,6.5,138],["TE",8.6,1.0,10.5,223],["WR",64.9,3.9,49.5,-170],["WR",64.9,3.9,53.5,-138],["WR",64.9,3.9,55.5,-127],["WR",64.9,3.9,50.5,-163],["TE",30.6,3.1,24.5,-117],["TE",30.6,3.1,21.5,-150],["TE",30.6,3.1,22.5,-138],["TE",30.6,3.1,20.5,-163],["TE",12.3,1.3,9.5,117],["TE",12.3,1.3,6.5,-127],["TE",12.3,1.3,7.5,-113],["TE",12.3,1.3,8.5,104],["TE",12.3,1.3,10.5,133],["RB",11.3,1.9,9.5,138],["RB",11.3,1.9,8.5,122],["RB",11.3,1.9,7.5,104],["RB",11.3,1.9,10.5,150],["WR",45.3,3.5,39.5,-108],["WR",45.3,3.5,36.5,-127],["WR",45.3,3.5,40.5,100],["TE",59.0,4.3,59.5,133],["TE",59.0,4.3,55.5,104],["TE",59.0,4.3,53.5,-104],["TE",59.0,4.3,56.5,113],["RB",39.8,4.2,29.5,-138],["RB",39.8,4.2,33.5,-108],["RB",39.8,4.2,32.5,-113],["RB",39.8,4.2,35.5,108],["WR",40.7,3.5,39.5,127],["WR",40.7,3.5,35.5,100],["WR",40.7,3.5,36.5,104],["WR",40.7,3.5,37.5,113],["WR",45.5,3.4,39.5,-108],["WR",45.5,3.4,40.5,-104],["WR",45.5,3.4,41.5,104],["WR",72.0,5.4,69.5,113],["WR",72.0,5.4,64.5,-108],["WR",72.0,5.4,65.5,-104],["WR",72.0,5.4,66.5,100],
  ];
  for (const [pos, y, r, l, f] of REC_DEC17)
    it(`rec_yds Dec 17 ${pos} ${y} (${r} rec) vs ${l} ≈ ${f}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.rec_yds, { rec_yds: y, rec: r }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(noPushProbs(m.at(l)).over - am(f))).toBeLessThan(0.016);
    });
  // Dec 17 passing yards [yds, completions, line, fair over]
  const PASS_DEC17: [number, number, number, number][] = [[277.6,22.1,249.5,-233],[277.6,22.1,274.5,104],[277.6,22.1,259.5,-163],[277.6,22.1,260.5,-156],[277.6,22.1,262.5,-150],[277.6,22.1,255.5,-186],[222.5,20.9,224.5,127],[222.5,20.9,220.5,108],[222.5,20.9,225.5,133],[222.5,20.9,218.5,104],[222.5,20.9,223.5,122],[222.5,20.9,226.5,138]];
  for (const [y, c, l, f] of PASS_DEC17)
    it(`pass_yds Dec 17 ${y} (${c} cmp) vs ${l} ≈ ${f}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.pass_yds, { pass_yds: y, pass_cmp: c }, {}, DEFAULT_SIM_SETTINGS)!;
      expect(Math.abs(noPushProbs(m.at(l)).over - am(f))).toBeLessThan(0.016);
    });
  for (const [m0, l, f] of REC)
    it(`rec ${m0} vs ${l} ≈ ${f}`, () => expect(Math.abs(noPushProbs(buildModel("NFL", MARKET_BY_KEY.rec, { rec: m0 }, {}, DEFAULT_SIM_SETTINGS)!.at(l)).over - am(f))).toBeLessThan(0.005));
  for (const [m0, l, f] of RUSH_ATT)
    it(`rush_att ${m0} vs ${l} ≈ ${f}`, () => expect(Math.abs(noPushProbs(buildModel("NFL", MARKET_BY_KEY.rush_att, { rush_att: m0 }, {}, DEFAULT_SIM_SETTINGS)!.at(l)).over - am(f))).toBeLessThan(0.005));
  for (const [pos, y, a, l, f] of RUSH_YDS)
    it(`rush_yds ${y} (${a} att) vs ${l} ≈ ${f}`, () => expect(Math.abs(noPushProbs(buildModel("NFL", MARKET_BY_KEY.rush_yds, { rush_yds: y, rush_att: a }, {}, DEFAULT_SIM_SETTINGS, "", pos)!.at(l)).over - am(f))).toBeLessThan(0.02));
  // anytime TD: [position, expected TDs, Unabated fair yes] (Dec 13 2026 screenshot)
  const atd: [string, number, number][] = [
    ["RB", 0.18, 532], ["RB", 0.25, 377], ["RB", 0.34, 271],
    ["QB", 0.14, 666], ["QB", 0.27, 323], ["TE", 0.04, 2458], ["TE", 0.12, 789], ["TE", 0.07, 1384],
    // Dec 17 screenshot (SF @ LAC)
    ["QB", 0.32, 265], ["RB", 0.1, 976], ["RB", 0.22, 431], ["TE", 0.1, 956],
    ["WR", 0.11, 867], ["WR", 0.24, 376], ["WR", 0.02, 4951], ["WR", 0.21, 435], ["WR", 0.47, 177], ["WR", 0.37, 231],
    // Dec 17 Unabated export
    ["RB", 0.58, 154], ["TE", 0.63, 114], ["WR", 0.49, 169], ["TE", 0.2, 456], ["QB", 0.19, 478], ["TE", 0.06, 1621], ["WR", 0.05, 1958],
    // Dec 24 screenshot (HOU @ PHI)
    ["RB", 0.15, 643], ["TE", 0.19, 482], ["TE", 0.22, 410], ["WR", 0.24, 376], ["WR", 0.14, 672], ["QB", 0.07, 1379],
  ];
  for (const [pos, lam, fair] of atd) {
    it(`anytime TD ${pos} ${lam} ≈ ${fair}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.anytime_td, { rush_td: lam, rec_td: 0 }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(m.at(0.5).over - am(fair))).toBeLessThan(pos === "RB" ? 0.006 : 0.0015);
    });
  }
  // High-projection backs: one curve can't hit both exactly, so the fit splits the gap (≤ 2 pts each)
  for (const [lam, fair] of [[1.15, -206], [1.05, -154]] as const) {
    it(`anytime TD RB ${lam} ≈ ${fair} (within 2 pts)`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.anytime_td, { rush_td: lam, rec_td: 0 }, {}, DEFAULT_SIM_SETTINGS, "", "RB")!;
      expect(Math.abs(m.at(0.5).over - am(fair))).toBeLessThan(0.02);
    });
  }
});

describe("double-double correction (fitted to real games)", () => {
  it("lowers role players, raises stars", async () => {
    const { calibrateDoubleDouble: c } = await import("../src/lib/ddCalibration");
    expect(c(0.1)).toBeGreaterThan(0.07); expect(c(0.1)).toBeLessThan(0.08);
    expect(c(0.019)).toBeLessThan(0.014);
    expect(c(0.656)).toBeGreaterThan(0.68);
    expect(Math.abs(c(0.3) - 0.29)).toBeLessThan(0.015);
  });
});

describe("FantasyPros team codes", () => {
  it("matches CLV/BLT/HST players", async () => {
    const { matchPlayer } = await import("@/lib/projections");
    const teams = { "NFL-CLE": { id: "NFL-CLE", abbr: "CLE", name: "Cleveland Browns" }, "NFL-BAL": { id: "NFL-BAL", abbr: "BAL", name: "Baltimore Ravens" } } as never;
    const players = [{ id: "a", name: "Shedeur Sanders", teamId: "NFL-CLE" }, { id: "b", name: "Lamar Jackson", teamId: "NFL-BAL" }] as never;
    expect(matchPlayer("Shedeur Sanders", "CLV", players, teams, {}).playerId).toBe("a");
    expect(matchPlayer("Lamar Jackson", "BLT", players, teams, {}).playerId).toBe("b");
  });
});

describe("Anytime TD stake table", () => {
  it("v1: odds band x edge band", async () => {
    const { atdStake } = await import("@/lib/atd");
    expect(atdStake(150, 0.05, "v1")).toBe(20);
    expect(atdStake(275, 0.12, "v1")).toBe(25);
    expect(atdStake(300, 0.16, "v1")).toBe(25);
    expect(atdStake(500, 0.11, "v1")).toBe(15);
    expect(atdStake(900, 0.08, "v1")).toBe(7.5);
    expect(atdStake(900, 0.16, "v1")).toBe(12.5);
    expect(atdStake(900, 0.25, "v1")).toBe(15);
  });
  it("v2, the one in use: 20% edge is the cutoff", async () => {
    const { atdStake, ATD_VERSION } = await import("@/lib/atd");
    expect(ATD_VERSION).toBe("v2");
    const at = (edge: number) => [-110, 200, 201, 450, 451, 800, 801, 2000, 2001].map((o) => atdStake(o, edge));
    expect(at(0.199)).toEqual([25, 25, 10, 10, 10, 10, 7.5, 7.5, 5]);
    expect(at(0.2)).toEqual([30, 30, 20, 20, 20, 20, 15, 15, 5]);
  });
});

describe("NBA positions (Unabated, Dec 17 POR @ IND)", () => {
  const am = (a: number) => (a > 0 ? 100 / (a + 100) : -a / (-a + 100));
  // [market, position, projection, line, Unabated fair over]
  const pts: [string, string, number, number, number][] = [
    ["stl", "C", 0.63, 0.5, 114], ["stl", "C", 0.4, 0.5, 203], ["stl", "C-F", 0.5, 0.5, 154], ["stl", "C-F", 0.87, 0.5, -139], ["stl", "F-C", 0.82, 0.5, -127],
    ["reb", "G-F", 2.75, 1.5, -211], ["reb", "G-F", 2.75, 2.5, 112], ["reb", "C-F", 6.23, 5.5, -113], ["reb", "C-F", 6.23, 6.5, 141],
  ];
  for (const [k, pos, m, l, f] of pts)
    it(`${k} ${pos} ${m} vs ${l} ≈ ${f}`, () => {
      const model = buildModel("NBA", MARKET_BY_KEY[k], { [k]: m }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(noPushProbs(model.at(l)).over - am(f))).toBeLessThan(0.01);
    });
  it("hybrids average both positions", () => {
    expect(posDisp({ G: 1, F: 2, C: 3 }, "G-F")).toBe(1.5);
    expect(posDisp({ G: 1, F: 2, C: 3 }, "C")).toBe(3);
    expect(posDisp({ G: 1, F: 2, C: 3 }, "")).toBeUndefined();
    expect(posDisp({ G: 1, F: 2, C: 3, centerHybrids: true }, "F-C")).toBe(3);
    expect(posDisp({ G: 1, F: 2, C: 3, centerHybrids: true }, "G-F")).toBe(1.5);
  });
});

describe("min line", () => {
  it("drops passing-yard lines under 99.5", async () => {
    const { belowMinLine } = await import("@/lib/markets");
    expect(belowMinLine("pass_yds", 49.5)).toBe(true);
    expect(belowMinLine("pass_yds", 99.5)).toBe(false);
    expect(belowMinLine("pass_yds", 160.5)).toBe(false);
    expect(belowMinLine("rush_yds", 9.5)).toBe(false);
  });
});

describe("basic login", () => {
  it("parses users, checks passwords and signs sessions", async () => {
    const { parseUsers, checkPassword, makeSession, readSession } = await import("@/lib/auth");
    process.env.AUTH_USERS = "A@x.com:pa:ss, b@y.com:two";
    expect(parseUsers(process.env.AUTH_USERS)).toEqual([{ email: "a@x.com", password: "pa:ss" }, { email: "b@y.com", password: "two" }]);
    expect(checkPassword("a@x.com", "pa:ss")).toBe(true);
    expect(checkPassword("A@X.com ", "pa:ss")).toBe(true);
    expect(checkPassword("a@x.com", "nope")).toBe(false);
    expect(checkPassword("c@z.com", "two")).toBe(false);
    const tok = await makeSession("b@y.com");
    expect(await readSession(tok)).toBe("b@y.com");
    expect(await readSession(tok.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).toBe(null); // tampered
    expect(await readSession(await makeSession("b@y.com", Date.now() - 40 * 864e5))).toBe(null); // expired
    process.env.AUTH_USERS = "a@x.com:pa:ss";
    expect(await readSession(tok)).toBe(null); // removed from the list / list changed
    delete process.env.AUTH_USERS;
  });
});
