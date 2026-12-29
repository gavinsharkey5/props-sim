import { describe, expect, it } from "vitest";
import { countBetFilters, passesBet, positionsOn } from "@/lib/betFilters";
import type { EvalProp } from "@/lib/evaluate";
import { MARKET_BY_KEY } from "@/lib/markets";

const ev = (o: { vals?: number[]; pos?: string; sport?: string; side?: string; dvpFavor?: number | null } = {}) =>
  ({ market: MARKET_BY_KEY.rush_yds, last10: (o.vals ?? [60, 60, 60, 60, 60, 60, 60, 40, 40, 40]).map((v) => ({ v, hit: false })), side: o.side ?? "over", dvpFavor: o.dvpFavor === undefined ? 0.7 : o.dvpFavor, game: { sport: o.sport ?? "NFL" }, player: { pos: o.pos ?? "RB" } }) as unknown as EvalProp;

describe("bet filters on parlay legs", () => {
  it("reads the side and line from the leg, or from its label", async () => {
    const { filterLegs } = await import("@/components/ParlayBoard");
    const e = { ...ev(), prop: { id: "p" }, line: 50.5 } as unknown as EvalProp; // over 50.5 hit 7 of 10
    const l = (label: string, o: object = {}) => ({ e, label, book: "dk", odds: 100, p: 0.5, edge: 0, ...o });
    const legs = [l("o50.5 RUSH YDS"), l("u50.5 RUSH YDS"), l("o65.5 Rush Yards"), l("x", { side: "over", line: 39.5 })];
    expect(filterLegs(legs, { hit: 70 }).map((x) => x.label)).toEqual(["o50.5 RUSH YDS", "x"]);
    expect(filterLegs(legs, { side: "under" }).map((x) => x.label)).toEqual(["u50.5 RUSH YDS"]);
  });
});

describe("bet filters", () => {
  it("lets everything through when nothing is on", () => {
    expect(passesBet(ev({ vals: [], dvpFavor: null, pos: "" }), "under", 50.5, {})).toBe(true);
    expect(countBetFilters({}, "NFL")).toBe(0);
  });
  it("keeps bets at or above the last 10 hit rate, for the side and line shown", () => {
    expect(passesBet(ev(), "over", 50.5, { hit: 70 })).toBe(true); // 7 of 10
    expect(passesBet(ev(), "over", 50.5, { hit: 80 })).toBe(false);
    expect(passesBet(ev(), "under", 50.5, { hit: 60 })).toBe(false); // 3 of 10
    expect(passesBet(ev(), "over", 65.5, { hit: 60 })).toBe(false);
    expect(passesBet(ev({ vals: [60, 60] }), "over", 50.5, { hit: 60 })).toBe(false); // too few games to tell
  });
  it("filters by side", () => {
    expect(passesBet(ev(), "over", 50.5, { side: "over" })).toBe(true);
    expect(passesBet(ev(), "under", 50.5, { side: "over" })).toBe(false);
  });
  it("reads the matchup for the side being bet", () => {
    expect(passesBet(ev({ dvpFavor: 0.6 }), "over", 50.5, { goodMatchup: true })).toBe(true);
    expect(passesBet(ev({ dvpFavor: 0.59 }), "over", 50.5, { goodMatchup: true })).toBe(false);
    expect(passesBet(ev({ dvpFavor: 0.2 }), "under", 50.5, { goodMatchup: true })).toBe(true); // bad for the over, good for the under
    expect(passesBet(ev({ dvpFavor: null }), "over", 50.5, { goodMatchup: true })).toBe(false);
  });
  it("groups positions and ignores ones picked in another sport", () => {
    expect(passesBet(ev({ pos: "WR" }), "over", 50.5, { pos: ["RB", "WR"] })).toBe(true);
    expect(passesBet(ev({ pos: "WR" }), "over", 50.5, { pos: ["QB"] })).toBe(false);
    expect(passesBet(ev({ pos: "SG", sport: "NBA" }), "over", 50.5, { pos: ["G"] })).toBe(true);
    expect(passesBet(ev({ pos: "SG", sport: "NBA" }), "over", 50.5, { pos: ["QB"] })).toBe(true);
    expect(passesBet(ev({ pos: "QB", sport: "CFB" }), "over", 50.5, { pos: ["QB"] })).toBe(true);
    expect(positionsOn({ pos: ["QB", "C"] }, "NBA")).toEqual(["C"]);
  });
  it("doesn't count Bet Side on Ladders, where it isn't offered", () => {
    expect(countBetFilters({ hit: 60, side: "under", goodMatchup: true, pos: ["QB"] }, "NFL")).toBe(4);
    expect(countBetFilters({ side: "under", pos: ["QB"] }, "NBA", true)).toBe(0);
  });
});
