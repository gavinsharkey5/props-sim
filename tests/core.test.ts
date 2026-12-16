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
  // PRA, Dec 15 2026 screenshot: [projection pts/reb/ast, line, Unabated fair over] — must match tightly
  const pra: [[number, number, number], number, number][] = [
    [[18.09, 5.66, 7.53], 33.5, 165], [[11.65, 4.95, 2.08], 16.5, -149], [[11.65, 4.95, 2.08], 17.5, -117], [[11.65, 4.95, 2.08], 14.5, -249],
    [[23.28, 4.67, 4.87], 34.5, 147], [[23.28, 4.67, 4.87], 36.5, 209], [[8.75, 2.75, 1.51], 14.5, 173],
    [[8.87, 2.48, 2.01], 11.5, -149], [[8.87, 2.48, 2.01], 12.5, -111], [[8.87, 2.48, 2.01], 14.5, 158],
  ];
  for (const [[pts, reb, ast], line, fair] of pra) {
    it(`pra ${pts}/${reb}/${ast} vs ${line} ≈ ${fair} (tight)`, () => {
      const m = buildModel("NBA", MARKET_BY_KEY.pra, { pts, reb, ast }, {}, DEFAULT_SIM_SETTINGS)!;
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(0.006);
    });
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
      expect(Math.abs(noPushProbs(m.at(line)).over - am(fair))).toBeLessThan(0.015);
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
  ];
  for (const [pos, y, r, l, f] of REC_YDS)
    it(`rec_yds ${pos} ${y} (${r} rec) vs ${l} ≈ ${f}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.rec_yds, { rec_yds: y, rec: r }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(noPushProbs(m.at(l)).over - am(f))).toBeLessThan(0.015);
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
  ];
  for (const [pos, lam, fair] of atd) {
    it(`anytime TD ${pos} ${lam} ≈ +${fair}`, () => {
      const m = buildModel("NFL", MARKET_BY_KEY.anytime_td, { rush_td: lam, rec_td: 0 }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      expect(Math.abs(m.at(0.5).over - am(fair))).toBeLessThan(0.003);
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
  it("odds band x edge band", async () => {
    const { atdStake } = await import("@/lib/atd");
    expect(atdStake(150, 0.05)).toBe(20);
    expect(atdStake(275, 0.12)).toBe(25);
    expect(atdStake(300, 0.16)).toBe(25);
    expect(atdStake(500, 0.11)).toBe(15);
    expect(atdStake(900, 0.08)).toBe(7.5);
    expect(atdStake(900, 0.16)).toBe(12.5);
    expect(atdStake(900, 0.25)).toBe(15);
  });
});
