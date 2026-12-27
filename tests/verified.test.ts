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
  it("keeps NFL QB rushing yards off Plays, but not RB, CFB or Paper Trades", () => {
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45)], opts)).toHaveLength(0);
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45)], { ...opts, unchecked: true })).toHaveLength(1);
    expect(collectPlays([ev("RB", "rush_yds", 49.5, 45)], opts)).toHaveLength(1);
    expect(collectPlays([ev("QB", "rush_yds", 49.5, 45, "CFB")], opts)).toHaveLength(1);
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
    expect(cardSide(atd(0.6), { ...o, maxEdge: 0.5 })).toBeNull();
  });
  it("keeps every Yes row, and unders on other markets", () => {
    expect(cardSide(atd(-0.05, "over"), o)).toBe("over");
    expect(cardSide(ev("RB", "rush_yds", 49.5, 45), o)).toBe("under");
  });
});

// CFB prices on main before the NFL change
const CFB_BEFORE: [string, Record<string, number>, number, string, number][] = [
  ["rec_yds", { rec_yds: 73.3, rec: 5.2 }, 69.5, "WR", 0.4763360033241112],
  ["rec_yds", { rec_yds: 43.2, rec: 5.2 }, 49.5, "TE", 0.3375442406969854],
  ["anytime_td", { rush_td: 0, rec_td: 0.9 }, 0.5, "WR", 0.5575621430431801],
  ["anytime_td", { rush_td: 0, rec_td: 0.37 }, 0.5, "TE", 0.3062853184238057],
  ["anytime_td", { rush_td: 0.81, rec_td: 0 }, 0.5, "RB", 0.5163729595028403],
];

describe("pricing scope", () => {
  it("leaves CFB receiving yards and touchdowns where they were", () => {
    for (const [m, means, line, pos, was] of CFB_BEFORE) expect(price("CFB", m, means, line, pos)).toBeCloseTo(was, 8);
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
