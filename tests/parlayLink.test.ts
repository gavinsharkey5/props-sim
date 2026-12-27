import { describe, expect, it } from "vitest";
import { parlayLink } from "@/lib/parlayLink";
import { currentParlay } from "@/store/parlaySlip";

describe("parlayLink: one link that fills a book's slip with every leg", () => {
  it("DraftKings: ids joined with +, escapes kept", () => {
    expect(parlayLink("draftkings", ["https://sportsbook.draftkings.com/?outcomes=0QA1%232_13L88808Q1-1Q20", "https://sportsbook.draftkings.com/?outcomes=0QA3%234_13L88808Q1-2Q20"]))
      .toBe("https://sportsbook.draftkings.com/?outcomes=0QA1%232_13L88808Q1-1Q20+0QA3%234_13L88808Q1-2Q20");
  });
  it("FanDuel: numbered market and selection ids", () => {
    expect(parlayLink("fanduel", ["https://sportsbook.fanduel.com/addToBetslip?marketId=42.1&selectionId=5", "https://sportsbook.fanduel.com/addToBetslip?marketId=42.2&selectionId=6"]))
      .toBe("https://sportsbook.fanduel.com/addToBetslip?marketId[0]=42.1&selectionId[0]=5&marketId[1]=42.2&selectionId[1]=6");
  });
  it("Caesars, theScore and BetMGM", () => {
    expect(parlayLink("caesars", ["https://sportsbook.caesars.com/?selectionIds=a&dl=betslip", "https://sportsbook.caesars.com/?selectionIds=b&dl=betslip"])).toBe("https://sportsbook.caesars.com/?selectionIds=a,b&dl=betslip");
    const ts = (id: string) => `https://sportsbook.thescore.bet/?market_selection_id[0]=${id}&odds_numerator[0]=2&odds_denominator[0]=1`;
    expect(parlayLink("thescore", [ts("a"), ts("b")])).toBe("https://sportsbook.thescore.bet/?market_selection_id[0]=a&odds_numerator[0]=2&odds_denominator[0]=1&market_selection_id[1]=b&odds_numerator[1]=2&odds_denominator[1]=1");
    const mgm = (id: string) => `https://sports.{state}.betmgm.com/en/sports?options=${id}&type=Single`;
    expect(parlayLink("betmgm", [mgm("6:1-2-3"), mgm("6:4-5-6")])).toBe("https://sports.{state}.betmgm.com/en/sports?options=6:1-2-3,6:4-5-6&type=Combo");
  });
  it("Fanatics: every leg in one list", () => {
    const l = (id: string) => `https://fanatics.onelink.me/5kut?deep_link_value=consume-betslip&pid=share_bet&deep_link_sub1=${encodeURIComponent(JSON.stringify({ legs: [{ eventId: id, marketId: "m", selectionId: "s" }] }))}`;
    const out = new URL(parlayLink("fanatics", [l("1"), l("2")])!);
    expect(out.searchParams.get("deep_link_value")).toBe("consume-betslip");
    expect(JSON.parse(out.searchParams.get("deep_link_sub1")!).legs.map((x: { eventId: string }) => x.eventId)).toEqual(["1", "2"]);
  });
  it("gives nothing when a leg has no link or the book can't be filled this way", () => {
    expect(parlayLink("fanduel", ["https://sportsbook.fanduel.com/addToBetslip?marketId=42.1&selectionId=5", undefined])).toBeNull();
    expect(parlayLink("hardrock", ["https://app.hardrock.bet/?deep_link_value=betslip/1", "https://app.hardrock.bet/?deep_link_value=betslip/2"])).toBeNull();
  });
});

describe("the Slip's copy of your parlay", () => {
  const p = { legs: [{ id: "a", name: "A", text: "o1.5" }, { id: "b", name: "B", text: "o2.5" }], offers: [{ book: "fanduel", odds: 200, dec: 3, stake: 15 }], partial: [{ book: "caesars", missing: ["a"] }], savedAt: 1000 };
  it("drops removed legs and their old prices, and expires after a day", () => {
    expect(currentParlay(p, ["a", "b"], 2000)).toBe(p);
    expect(currentParlay(p, ["b"], 2000)).toMatchObject({ legs: [{ id: "b" }], offers: [], partial: [] });
    expect(currentParlay(p, [], 2000)).toBeNull();
    expect(currentParlay(p, ["a", "b"], 1000 + 25 * 3600e3)).toBeNull();
  });
});
