import { expect, it } from "vitest";
import { packReplay, restake, unpackReplay, winRates } from "@/lib/paper/replay";
import type { PaperBet } from "@/lib/paper/types";

const bet = (o: Partial<PaperBet>): PaperBet => ({ id: "x", kind: "main", sport: "NBA", date: "2026-11-05", loggedAt: "", market: "pts", side: "over", line: 20.5, playerId: "NBA-1", player: "A", team: "BOS", opp: "NYK", start: "2026-11-06T00:30:00Z", book: "fanduel", odds: -110, prob: 0.654321, edge: 0.25678, stake: 25, proj: { mean: 23.456 }, status: "won", profit: 22.73, actual: 24, ...o });

it("keeps what the page shows through packing, and drops stray prices", () => {
  const dd = bet({ kind: "doubles", market: "dd", line: undefined, actual: undefined, proj: { pts: 20, reb: 10, ast: 3 }, result: { pts: 22, reb: 11, ast: 2, min: 30 }, status: "lost", profit: -25, prob: 0.3, scratched: ["B"] });
  const out = unpackReplay(JSON.parse(JSON.stringify(packReplay([bet({}), dd, bet({ edge: 13.6, odds: 3050 })]))), "NBA");
  expect(out).toHaveLength(2);
  expect(out[0]).toMatchObject({ kind: "main", line: 20.5, odds: -110, prob: 0.6543, edge: 0.2568, proj: { mean: 23.46 }, status: "won", profit: 22.73, actual: 24, sport: "NBA" });
  expect(out[0].close).toBeUndefined(); // one price per bet, so no closing line value
  expect(out[1]).toMatchObject({ proj: { pts: 20, reb: 10, ast: 3 }, result: { pts: 22, reb: 11, ast: 2 }, scratched: ["B"] });
  expect(out[1].line).toBeUndefined();
  expect(new Set(out.map((b) => b.id)).size).toBe(2);
});

it("puts past bets at today's stakes", () => {
  const [alt, dd, main, lost] = restake([bet({ kind: "alt", odds: 300 }), bet({ kind: "doubles", market: "dd", status: "void", profit: 0 }), bet({ odds: 100 }), bet({ kind: "alt", status: "lost", profit: -25 })], "NBA");
  expect([alt.stake, alt.profit, dd.stake, dd.profit, main.stake, main.profit, lost.profit]).toEqual([12.5, 37.5, 12.5, 0, 25, 25, -12.5]);
  expect(restake([bet({ sport: "NFL", market: "anytime_td", odds: 900, edge: 0.002, status: "lost" })], "NFL")[0]).toMatchObject({ stake: 7.5, profit: -7.5 });
});
it("keeps past star ladders with two rungs up to +500, on one unit", () => {
  const rung = (playerId: string, line: number, odds: number) => bet({ kind: "star", playerId, line, odds });
  const out = restake([rung("a", 29.5, 450), rung("a", 24.5, 150), rung("a", 26.5, 250), rung("a", 34.5, 1200), rung("b", 24.5, 200), rung("b", 29.5, 700)], "NBA");
  expect(out.map((b) => [b.playerId, b.line, b.stake])).toEqual([["a", 24.5, 11.5], ["a", 26.5, 8.25], ["a", 29.5, 5.25]]);
});
it("compares wins with what we expected", () => {
  expect(winRates([bet({ prob: 0.6 }), bet({ prob: 0.4, status: "lost" }), bet({ prob: 0.9, status: "void" })])).toEqual({ won: 0.5, expected: 0.5 });
  expect(winRates([])).toBeNull();
});
