import { describe, expect, it } from "vitest";
import { cardSide, collectPlays } from "@/lib/plays";
import { MARKET_BY_KEY } from "@/lib/markets";
import { DEFAULT_SIM_SETTINGS, buildModel, noPushProbs } from "@/lib/sim";
import { runAudit, summarize } from "@/lib/audit";
import { unverified } from "@/lib/verified";
import type { EvalProp } from "@/lib/evaluate";
import type { Sport } from "@/lib/types";

const ev = (pos: string, market: string, line: number, projection: number, sport: Sport = "NFL") =>
  ({
    prop: { id: `${pos}-${market}` }, player: { id: pos, name: pos, pos }, game: { id: "g", sport }, market: MARKET_BY_KEY[market], side: "under", line, projection,
    books: [{ book: "dk", line, over: -110, under: 110, edgeOver: -0.2, edgeUnder: 0.23, pOver: 0.4, pUnder: 0.6 }],
  }) as unknown as EvalProp;
const price = (sport: Sport, market: string, means: Record<string, number>, line: number, pos: string) =>
  noPushProbs(buildModel(sport, MARKET_BY_KEY[market], means, {}, DEFAULT_SIM_SETTINGS, "x", pos)!.at(line)).over;

describe("bets Unabated can't check", () => {
  const opts = { myBooks: ["dk"], floor: 0.1, alts: false };
  it("keeps NFL and college QB rushing yards off Plays, but not RB or Paper Trades", () => {
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45)], opts)).toHaveLength(0);
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45)], { ...opts, unchecked: true })).toHaveLength(1);
    expect(collectPlays([ev("RB", "rush_yds", 49.5, 45)], opts)).toHaveLength(1);
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45, "CFB")], opts)).toHaveLength(0);
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45, "CFB")], { ...opts, unchecked: true })).toHaveLength(1);
    expect(collectPlays([ev("RB", "rush_yds", 49.5, 45, "CFB")], opts)).toHaveLength(1);
  });
  it("lets a QB's rush attempts through when rushing yards is left out", () => {
    const att = ev("QB", "rush_att", 8.5, 8.3);
    att.books[0].edgeUnder = 0.12;
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45), att], opts).map((p) => p.e.market.key)).toEqual(["rush_att"]);
  });
  it("keeps NBA markets no audit has covered off Plays, but labels them and logs them in Paper Trades", () => {
    for (const m of ["tov", "sb", "fga", "fg3a", "ftm", "q1pts", "q1reb", "q1ast"]) {
      const e = ev("SF", m, 2.5, 2, "NBA");
      expect(collectPlays([e], opts), m).toHaveLength(0);
      expect(collectPlays([e], { ...opts, unchecked: true }), m).toHaveLength(1);
      expect(unverified(e), m).toBeTruthy();
    }
    for (const m of ["dd", "td"]) expect(unverified(ev("SF", m, 0.5, 0.2, "NBA")), m).toBeTruthy();
    for (const m of ["pts", "reb", "ast", "fg3m", "blk", "stl", "pa", "pr", "pra", "ra"]) {
      const e = ev("SF", m, 2.5, 2, "NBA");
      expect(collectPlays([e], opts), m).toHaveLength(1);
      expect(unverified(e), m).toBeNull();
    }
  });
  it("labels QB rushing yards and far-off WR/TE receiving lines only", () => {
    expect(unverified(ev("QB", "rush_yds", 49.5, 45))).toBeTruthy();
    expect(unverified(ev("QB", "rush_yds", 49.5, 45, "CFB"))).toBeTruthy();
    expect(unverified(ev("WR", "rec_yds", 95.5, 101.9))).toBeNull();
    expect(unverified(ev("WR", "rec_yds", 95.5, 101.9), 149.5)).toBeTruthy();
    expect(unverified(ev("TE", "rec_yds", 9.5, 43.2))).toBeTruthy();
    expect(unverified(ev("WR", "rec_yds", 0.5, 9))).toMatch(/too high/);
    expect(unverified(ev("RB", "rec_yds", 60.5, 26.6))).toBeNull();
    expect(unverified(ev("WR", "rec_yds", 149.5, 101.9, "CFB"))).toBeNull();
  });
});

describe("No Anytime TD on NFL Player Cards", () => {
  const o = { myBooks: ["dk"], minLiquidity: 10, atdFloor: 0.01 };
  const atd = (edgeOver: number, side: "over" | "under" = "under") => {
    const e = ev("RB", "anytime_td", 0.5, 0.4);
    e.side = side; e.books[0].edgeOver = edgeOver;
    return e;
  };
  it("leaves it off when Yes has no edge, and shows Yes when it does", () => {
    expect(cardSide(atd(-0.05), o)).toBeNull();
    expect(cardSide(atd(0.03), o)).toBe("over");
    expect(cardSide(atd(0.03), { ...o, myBooks: ["fd"] })).toBeNull();
  });
  it("keeps every Yes row, and unders on other markets", () => {
    expect(cardSide(atd(-0.05, "over"), o)).toBe("over");
    expect(cardSide(ev("RB", "rush_yds", 49.5, 45), o)).toBe("under");
  });
});

// Unabated's college fair odds, Dec 31, 2026: [market, means, line, position, chance of the over]
const CFB_UNABATED: [string, Record<string, number>, number, string, number][] = [
  ["pass_yds", { pass_yds: 302, pass_cmp: 21.6 }, 260.5, "QB", 0.658],
  ["pass_yds", { pass_yds: 217.9, pass_cmp: 20.3 }, 269.5, "QB", 0.237],
  ["pass_cmp", { pass_cmp: 18.3 }, 15.5, "QB", 0.664],
  ["pass_cmp", { pass_cmp: 14.6 }, 19.5, "QB", 0.169],
  ["rush_yds", { rush_yds: 75.6 }, 59.5, "RB", 0.632],
  ["rec_yds", { rec_yds: 31.8, rec: 2 }, 19.5, "WR", 0.571],
  ["rec_yds", { rec_yds: 41.6, rec: 4.7 }, 35.5, "TE", 0.517],
  ["anytime_td", { rush_td: 0.8, rec_td: 0 }, 0.5, "RB", 0.493],
  ["anytime_td", { rush_td: 0, rec_td: 0.6 }, 0.5, "WR", 0.437],
];

describe("pricing scope", () => {
  it("prices college within 1.5 points of Unabated", () => {
    for (const [m, means, line, pos, theirs] of CFB_UNABATED) expect(Math.abs(price("CFB", m, means, line, pos) - theirs), `${m} ${line}`).toBeLessThan(0.015);
  });
  it("leaves the NFL completions spread alone", () => {
    expect(DEFAULT_SIM_SETTINGS.stats["NFL:pass_cmp"].disp).toBe(1.45);
    expect(price("CFB", "pass_cmp", { pass_cmp: 18.3 }, 15.5, "QB")).toBeLessThan(price("NFL", "pass_cmp", { pass_cmp: 18.3 }, 15.5, "QB"));
  });
  it("ignores completions for college passing yards, as Unabated does", () => {
    const at = (pass_cmp: number) => price("CFB", "pass_yds", { pass_yds: 191, pass_cmp }, 199.5, "QB");
    expect(at(19)).toBeCloseTo(at(18.3), 10);
  });
  it("never raises a college over as the line rises", () => {
    for (const [m, means, pos] of [["pass_yds", { pass_yds: 210 }, "QB"], ["rush_yds", { rush_yds: 12 }, "RB"], ["rec_yds", { rec_yds: 9, rec: 0.8 }, "WR"]] as const) {
      let last = 1;
      for (let line = 0.5; line < 320; line++) { const p = price("CFB", m, means, line, pos); expect(p).toBeLessThanOrEqual(last + 1e-9); expect(p).toBeGreaterThanOrEqual(0); last = p; }
    }
  });
  it("never lowers the touchdown chance as the projection rises", () => {
    for (const pos of ["RB", "WR", "TE", "QB"]) {
      let last = 0;
      for (let td = 0.02; td < 1.6; td += 0.01) { const p = price("NFL", "anytime_td", { rush_td: td, rec_td: 0 }, 0.5, pos); expect(p).toBeGreaterThan(last); last = p; }
    }
  });
});

describe("audit at a whole percent", () => {
  const csv = (market: string, label: string, proj: number, line: number, fair: string) => `sport,market,player,position,team,proj_1_label,proj_1,line,fair_over\nNFL,${market},A,WR,IND,${label},${proj},${line},${fair}`;
  it("marks only the markets Unabated rounds, and keeps the exact gap", () => {
    const { lines } = runAudit(csv("Passing Completions", "Comp", 25.7, 26.5, "+133"), DEFAULT_SIM_SETTINGS);
    expect(typeof lines[0].sameWhole).toBe("boolean");
    expect(Number.isInteger(lines[0].diff!)).toBe(false);
    const rec = runAudit(csv("Receptions", "Rec", 5.2, 4.5, "-146"), DEFAULT_SIM_SETTINGS).lines;
    expect(rec[0].sameWhole).toBeUndefined();
    expect(summarize(rec)[0].same).toBeNull();
  });
});
