import { describe, expect, it } from "vitest";
import { legTab } from "@/components/ParlayBuilder";
import { BOARD_MARKETS } from "@/lib/gameBoard";
import { builderLegs, DEFAULT_LADDER_PARLAY, type Leg } from "@/components/ParlayBoard";

const leg = (sport: string, key: string, type: Leg["type"]) => ({ e: { player: { sport }, market: { key } }, type }) as unknown as Leg;

describe("parlay builder buttons", () => {
  it("sorts football legs by stat, main and alt lines together", () => {
    for (const type of ["main", "alt"] as const) {
      expect(["pass_cmp", "pass_yds"].map((k) => legTab(leg("NFL", k, type)))).toEqual(["pass", "pass"]);
      expect(legTab(leg("NFL", "rush_yds", type))).toBe("rush");
      expect(["rec", "rec_yds"].map((k) => legTab(leg("CFB", k, type)))).toEqual(["recs", "rec"]);
    }
    expect(legTab(leg("NFL", "anytime_td", "atd"))).toBe("td");
    expect(legTab(leg("CFB", "first_td", "main"))).toBe("other");
  });
  it("sorts NBA legs by stat too, with steals and blocks under Other", () => {
    expect(legTab(leg("NBA", "pts", "main"))).toBe("pts");
    expect(legTab(leg("NBA", "reb", "alt"))).toBe("reb");
    expect(legTab(leg("NBA", "stl", "main"))).toBe("other");
  });
  it("opens the list on the same stat for every board market", () => {
    for (const sport of ["NFL", "CFB", "NBA"] as const) for (const [key] of BOARD_MARKETS[sport]) expect(["pass", "rush", "rec", "recs", "td", "pts", "reb", "ast", "threes"]).toContain(legTab(leg(sport, key, "main")));
  });
});

describe("parlay builder rows", () => {
  const mk = (label: string, o: Partial<Leg>) => ({ e: { player: { id: "A", sport: "NFL" }, market: { key: "rush_yds" } }, label, book: "draftkings", odds: 100, p: 0.5, edge: 0.1, side: label.startsWith("u") ? "under" : "over", line: +label.slice(1), type: "alt", ...o }) as unknown as Leg;
  const from = [mk("u17.5", { type: "main", isMain: true, edge: 0.4 }), mk("o30.5", { edge: 0.5 }), mk("o17.5", { type: "main", isMain: true, edge: -0.1 })];

  it("lists the main over even without an edge, marked so a row never suggests it", () => {
    const pool = builderLegs([from[0], from[2]], ["draftkings"], DEFAULT_LADDER_PARLAY);
    expect(pool.map((l) => [l.label, !!l.long])).toEqual([["u17.5", false], ["o17.5", true]]);
  });
  it("does not list a market only because of its main over", () => {
    expect(builderLegs(from.slice(2), ["draftkings"], DEFAULT_LADDER_PARLAY)).toEqual([]);
  });
});
