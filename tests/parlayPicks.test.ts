import { describe, expect, it } from "vitest";
import { legLabel } from "@/components/boardLegs";
import { togglePick } from "@/components/parlayPrice";
import { MARKET_BY_KEY } from "@/lib/markets";

const id = (player: string, market: string, line: number) => `${player}|${legLabel(MARKET_BY_KEY[market], "over", line)}`;

describe("tapping a price on Build a Parlay's board", () => {
  const rec50 = id("NFL-1", "rec_yds", 49.5), rec60 = id("NFL-1", "rec_yds", 59.5);
  it("adds a rung, and a second tap takes it out", () => {
    expect(togglePick([], rec50)).toEqual([rec50]);
    expect(togglePick([rec50], rec50)).toEqual([]);
  });
  it("swaps to another rung of the same player and market", () => {
    expect(togglePick([rec50], rec60)).toEqual([rec60]);
    expect(togglePick([`NFL-1|u62.5 ${MARKET_BY_KEY.rec_yds.short}`], rec60)).toEqual([rec60]);
  });
  it("keeps the same player's other markets, and other players", () => {
    const keep = [id("NFL-1", "rush_yds", 19.5), id("NFL-1", "anytime_td", 0.5), id("NFL-11", "rec_yds", 49.5)];
    expect(togglePick([...keep, rec50], rec60)).toEqual([...keep, rec60]);
  });
  it("names an anytime touchdown the way Build a Parlay does", () => {
    expect(id("NFL-1", "anytime_td", 0.5)).toBe("NFL-1|Anytime TD");
  });
});
