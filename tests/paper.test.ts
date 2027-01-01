import { describe, expect, it } from "vitest";
import { clv, gameLogHref, gameOf, gradeAlt, gradeBet, ladderStakes, stakeFor, summarizePaper, type PaperBet } from "@/lib/paper/types";

const bet = (o: Partial<PaperBet>): PaperBet => ({
  id: "x", date: "2026-12-17", loggedAt: "", market: "dd", side: "over", playerId: "NBA-1", player: "A", team: "IND", opp: "POR",
  start: "2026-12-18T00:00:00Z", book: "fanduel", odds: 200, prob: 0.45, edge: 0.35, stake: 20, proj: {}, status: "open", ...o,
});

describe("paper trading", () => {
  it("grades double-doubles and triple-doubles", () => {
    expect(gradeBet(bet({}), { pts: 12, reb: 10, ast: 3, min: 30 })).toEqual({ status: "won", profit: 40 });
    expect(gradeBet(bet({}), { pts: 25, reb: 9, ast: 9, min: 30 })).toEqual({ status: "lost", profit: -20 });
    expect(gradeBet(bet({ market: "td", odds: 900 }), { pts: 10, reb: 10, ast: 10, min: 36 })).toEqual({ status: "won", profit: 180 });
    expect(gradeBet(bet({ market: "td" }), { pts: 30, reb: 12, ast: 9, min: 36 }).status).toBe("lost");
    expect(gradeBet(bet({ side: "under", odds: -150 }), { pts: 30, reb: 4, ast: 5, min: 30 })).toEqual({ status: "won", profit: 13.33 });
  });
  it("voids players who don't play", () => {
    expect(gradeBet(bet({}), null)).toEqual({ status: "void", profit: 0 });
    expect(gradeBet(bet({}), { pts: 0, reb: 0, ast: 0, min: 0 }).status).toBe("void");
  });
  it("grades alt lines from the market's stats", () => {
    const alt = { side: "over" as const, stake: 20, odds: 200, line: 14.5 };
    expect(gradeAlt(alt, ["pts", "ast"], { min: 30, pts: 12, ast: 3 })).toEqual({ status: "won", profit: 40, actual: 15 });
    expect(gradeAlt(alt, ["pts", "ast"], { min: 30, pts: 10, ast: 4 })).toEqual({ status: "lost", profit: -20, actual: 14 });
    expect(gradeAlt({ ...alt, side: "under", line: 59.5 }, ["rec_yds"], { min: 1, rec_yds: 41 })).toMatchObject({ status: "won", actual: 41 });
    expect(gradeAlt({ ...alt, line: 15 }, ["pts", "ast"], { min: 30, pts: 12, ast: 3 })).toMatchObject({ status: "push", profit: 0 });
    expect(gradeAlt(alt, ["pts"], null).status).toBe("void");
    expect(gradeAlt(alt, ["pts"], { min: 0 }).status).toBe("void");
  });
  it("computes CLV and ROI", () => {
    expect(clv(bet({ odds: 200, close: { book: "fanduel", odds: 150, at: "" } }))).toBeCloseTo(0.2, 6);
    const s = summarizePaper([bet({ status: "won", profit: 40 }), bet({ status: "lost", profit: -20 }), bet({ status: "void", profit: 0 }), bet({})]);
    expect(s).toMatchObject({ bets: 4, won: 1, lost: 1, voided: 1, open: 1, staked: 40, profit: 20, roi: 0.5 });
  });
});

describe("game name", () => {
  it("is the same for bets on either team", () => {
    expect(gameOf({ team: "LAL", opp: "HOU" })).toBe("HOU vs LAL");
    expect(gameOf({ team: "HOU", opp: "LAL" })).toBe("HOU vs LAL");
  });
});

describe("game log link", () => {
  it("opens on the bet's market, line and side", () => {
    expect(gameLogHref({ playerId: "NBA-3112335", market: "pts", line: 29.5, side: "under" })).toBe("/player/NBA-3112335?market=pts&line=29.5&side=under&from=paper");
  });
  it("leaves the line out for a double-double", () => {
    expect(gameLogHref({ playerId: "NBA-3112335", market: "dd", side: "over" })).toBe("/player/NBA-3112335?market=dd&side=over&from=paper");
  });
});

it("stakes half a unit on alternates and a full unit on everything else", () => {
  expect([stakeFor("alt", "NBA"), stakeFor("doubles", "NBA"), stakeFor("alt", "NFL")]).toEqual([12.5, 12.5, 15]);
  expect([stakeFor("main", "NBA"), stakeFor("star", "NBA"), stakeFor("ladder", "NFL"), stakeFor("main", "NFL")]).toEqual([25, 25, 30, 30]);
});
it("splits one unit over a ladder so each rung pays about the same", () => {
  expect(ladderStakes(25, [150, 250, 450])).toEqual([11.5, 8.25, 5.25]);
  for (const odds of [[-120, 140, 300], [300, 400, 450, 500], [110, 500]]) expect(ladderStakes(30, odds).reduce((a, b) => a + b, 0)).toBe(30);
});
it("stakes Anytime TDs from the TD Allocation table", () => {
  const td = (odds: number, edge: number, side: "over" | "under" = "over") => stakeFor("main", "NFL", { market: "anytime_td", side, odds, edge });
  expect([td(160, 0.05), td(300, 0.12), td(700, 0.2), td(900, 0.002), td(1500, 0.3)]).toEqual([25, 10, 20, 7.5, 15]);
  expect(stakeFor("main", "NFL", { market: "rec_yds", side: "over", odds: 300, edge: 0.3 })).toBe(30);
});
