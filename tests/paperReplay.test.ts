import { expect, it } from "vitest";
import { packReplay, replayType, unpackReplay, winRates } from "@/lib/paper/replay";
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

it("groups bets by type and compares wins with what we expected", () => {
  expect([bet({}), bet({ market: "anytime_td" }), bet({ kind: "alt" }), bet({ kind: "doubles" }), bet({ kind: "star" })].map(replayType)).toEqual(["Main Lines", "Anytime TDs", "Alternates", "Double & Triple-Doubles", "Star Ladders"]);
  expect(winRates([bet({ prob: 0.6 }), bet({ prob: 0.4, status: "lost" }), bet({ prob: 0.9, status: "void" })])).toEqual({ won: 0.5, expected: 0.5 });
  expect(winRates([])).toBeNull();
});
