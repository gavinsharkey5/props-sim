import { describe, expect, it } from "vitest";
import { mainLine, nflSeason, parseLines, type HistOdds, type SavedLine } from "@/lib/data/nflLines";

const o = (name: string, description: string, price: number, point?: number) => ({ name, description, price, point });
const odds = (bookmakers: HistOdds["data"]["bookmakers"]): HistOdds => ({ timestamp: "2026-12-20T17:50:36Z", data: { id: "x", commence_time: "2026-12-20T18:00:00Z", bookmakers } });

describe("saved lines", () => {
  it("keeps each book's line and prices by player and market", () => {
    const r = parseLines(odds([
      { key: "fanduel", markets: [{ key: "player_rush_yds", outcomes: [o("Over", "Chuba Hubbard", -113, 80.5), o("Under", "Chuba Hubbard", -113, 80.5)] }] },
      { key: "williamhill_us", markets: [{ key: "player_anytime_td", outcomes: [o("Yes", "Chuba Hubbard", -140)] }] },
      { key: "unknownbook", markets: [{ key: "player_rush_yds", outcomes: [o("Over", "Chuba Hubbard", 100, 1.5)] }] },
    ]), [{ id: "1", name: "Chuba Hubbard" }]);
    expect(r.players).toEqual({ 1: { rush_yds: [["fanduel", 80.5, -113, -113]], anytime_td: [["caesars", 0.5, -140, null]] } });
  });

  it("never takes a player who sat out for a teammate with a similar name", () => {
    const names = ["Jordan Addison", "Drake Dabney", "Trevor Etienne", "Franklin Gore Jr.", "Matthew Hibner", "A.J. Brown"];
    const r = parseLines(odds([{ key: "fanduel", markets: [{ key: "player_anytime_td", outcomes: names.map((n) => o("Yes", n, 200)) }] }]),
      [{ id: "mason", name: "Jordan Mason" }, { id: "maye", name: "Drake Maye" }, { id: "gore", name: "Frank Gore Jr." }, { id: "hib", name: "Matt Hibner" }, { id: "ajb", name: "AJ Brown" }]);
    expect(Object.keys(r.players).sort()).toEqual(["ajb", "gore", "hib"]);
    expect(r.misses).toEqual(["Jordan Addison", "Drake Dabney", "Trevor Etienne"]);
  });

  it("shows the line most books had, priced at FanDuel, then DraftKings, BetMGM, Caesars, then anyone", () => {
    const rows: SavedLine[] = [["draftkings", 81.5, -112, -112], ["caesars", 81.5, -121, -111], ["fanduel", 80.5, -113, -113], ["betrivers", 83.5, -115, -114]];
    expect(mainLine(rows)).toEqual({ line: 81.5, odds: -112 });
    expect(mainLine([["hardrock", 4.5, 105, -130]])).toEqual({ line: 4.5, odds: 105 });
    expect(mainLine([["fanduel", 3.5, null, -140], ["betrivers", 3.5, 120, -150]])).toEqual({ line: 3.5, odds: 120 });
    expect(mainLine([["a", 10.5, 100, 100], ["b", 12.5, 100, 100], ["c", 13.5, 100, 100]])!.line).toBe(12.5);
    expect(mainLine([])).toBeNull();
  });

  it("names a season for the year it starts", () => expect(["2026-09-13", "2027-01-03"].map(nflSeason)).toEqual([2026, 2026]));
});
