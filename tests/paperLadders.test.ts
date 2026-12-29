import { describe, expect, it } from "vitest";
import { canPaper, canRemove, ladderBets, ladderId, mergeLadders, type LadderInput } from "@/lib/paper/ladders";
import { paperNews, seenNow } from "@/lib/paper/news";
import type { PaperBet } from "@/lib/paper/types";
import type { Slate } from "@/lib/types";

const now = new Date("2026-12-29T00:00:00Z");
const start = "2026-12-29T01:00:00Z"; // Dec 28, 8 PM ET
const slate = {
  games: [{ id: "g", sport: "NBA", homeId: "h", awayId: "a", start, status: "pregame" }],
  players: { p: { id: "p", name: "Saddiq Bey", teamId: "a" }, q: { id: "q", name: "Someone Else", teamId: "z" } },
  teams: { h: { abbr: "TOR" }, a: { abbr: "NOP" } },
} as unknown as Slate;
const rung = (line: number, odds = 250) => ({ line, book: "fanduel", odds, prob: 0.35, edge: 0.22 });
const input = (o: Partial<LadderInput> = {}): LadderInput => ({ sport: "NBA", playerId: "p", gameId: "g", market: "pts", main: 14.5, mean: 17, rungs: [rung(19.5), rung(24.5, 500)], ...o });

describe("ladders to Paper Trades", () => {
  it("makes one bet per picked rung, with the game taken from the slate", () => {
    const bets = ladderBets(input(), slate, now) as PaperBet[];
    expect(bets.map((b) => [b.line, b.odds])).toEqual([[19.5, 250], [24.5, 500]]);
    expect(bets[0]).toMatchObject({ id: ladderId(start, "p", "pts", 19.5), kind: "ladder", date: "2026-12-28", player: "Saddiq Bey", team: "NOP", opp: "TOR", side: "over", main: 14.5, stake: 20, status: "open" });
  });
  it("refuses started games, wrong players, bad rungs and bets no box score can grade", () => {
    expect(ladderBets(input(), slate, new Date("2026-12-29T01:30:00Z"))).toMatch(/started/);
    expect(ladderBets(input({ playerId: "q" }), slate, now)).toMatch(/slate/);
    expect(ladderBets(input({ rungs: [] }), slate, now)).toMatch(/rung/);
    expect(ladderBets(input({ rungs: [{ ...rung(19.5), odds: 5 }] }), slate, now)).toMatch(/rung/);
    expect(ladderBets(input({ market: "q1pts" }), slate, now)).toMatch(/graded/);
    expect([canPaper("NBA", "pra"), canPaper("NFL", "rec_yds"), canPaper("NFL", "kick_pts"), canPaper("CFB", "rec_yds"), canPaper("NBA", "dd")]).toEqual([true, true, false, false, false]);
  });
  it("keeps the first price when a rung is added twice, and lets it go only before the start", () => {
    const had = ladderBets(input({ rungs: [rung(19.5)] }), slate, now) as PaperBet[];
    const all = mergeLadders(had, ladderBets(input({ rungs: [rung(19.5, 300), rung(24.5)] }), slate, now) as PaperBet[]);
    expect(all.map((b) => [b.line, b.odds])).toEqual([[19.5, 250], [24.5, 250]]);
    expect([canRemove(had[0], now), canRemove(had[0], new Date(start)), canRemove({ ...had[0], status: "won" }, now)]).toEqual([true, false, false]);
  });
  it("pops up when your rungs settle, once, and not when you add them", () => {
    const auto = { id: "x", loggedAt: "2026-12-28T20:00", status: "open" } as PaperBet;
    const seen = { logged: auto.loggedAt, open: ["x"] }; // saved by a browser before ladders existed
    const mine = ladderBets(input(), slate, now) as PaperBet[];
    expect(paperNews([auto, ...mine], seen)).toBeNull();
    const done = [auto, { ...mine[0], status: "won", profit: 50 } as PaperBet, mine[1]];
    expect(paperNews(done, seen)).toMatchObject({ added: [], settled: 1, won: 1, profit: 50 });
    expect(paperNews(done, seenNow(done))).toBeNull();
    // adding a rung must not hide a site bet logged a little earlier
    expect(paperNews([...done, { ...auto, id: "y", loggedAt: "2026-12-28T21:00", team: "NOP", opp: "TOR" }], seenNow(done))?.added[0].count).toBe(1);
  });
});
