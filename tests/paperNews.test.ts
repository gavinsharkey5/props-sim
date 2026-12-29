import { describe, expect, it } from "vitest";
import { paperNews, seenNow } from "@/lib/paper/news";
import type { PaperBet } from "@/lib/paper/types";

const bet = (id: string, loggedAt: string, o: Partial<PaperBet> = {}) => ({ id, loggedAt, status: "open", team: "NOP", opp: "TOR", sport: "NBA", ...o }) as PaperBet;

describe("Paper Trades pop-up", () => {
  const old = [bet("a", "2026-12-28T20:00"), bet("b", "2026-12-28T20:00", { status: "lost", profit: -20 })];
  it("stays quiet when nothing changed, including a new closing price", () => {
    expect(paperNews(old.map((b) => ({ ...b, close: { book: "fd", odds: 100, at: "x" } })), seenNow(old))).toBeNull();
  });
  it("counts new bets by sport and game, both teams of a game once", () => {
    const now = [...old, bet("c", "2026-12-29T00:15"), bet("d", "2026-12-29T00:15", { team: "TOR", opp: "NOP" }), bet("e", "2026-12-29T00:15", { sport: "NFL", team: "DET", opp: "NYG" })];
    expect(paperNews(now, seenNow(old))?.added).toEqual([{ sport: "NBA", count: 2, games: ["NOP–TOR"] }, { sport: "NFL", count: 1, games: ["DET–NYG"] }]);
  });
  it("reports results once, and never bets that were already settled", () => {
    const now = [{ ...old[0], status: "won", profit: 50 } as PaperBet, old[1]];
    expect(paperNews(now, seenNow(old))).toMatchObject({ added: [], settled: 1, won: 1, lost: 0, profit: 50 });
    expect(paperNews(now, seenNow(now))).toBeNull();
  });
  it("works from an empty history", () => {
    expect(paperNews([bet("a", "2026-12-28T20:00")], seenNow([]))?.added[0].count).toBe(1);
  });
});
