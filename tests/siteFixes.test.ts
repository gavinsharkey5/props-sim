import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { injuriesByPlayer } from "../src/lib/data/news";
import { injuryText } from "../src/lib/injury";
import { shouldReadOdds } from "../src/lib/paper/schedule";
import { mainPrices } from "../src/lib/plays";
import type { EvalBook } from "../src/lib/evaluate";

describe("Player Cards main line", () => {
  const book = (b: Partial<EvalBook>): EvalBook => ({ book: "fanduel", line: 24.5, over: -110, under: -110, edgeOver: 0.5, edgeUnder: -0.5, pOver: 0.8, pUnder: 0.2, ...b }) as EvalBook;
  const o = { myBooks: ["fanduel", "novig", "kalshi"], minLiquidity: 10 };
  it("ignores a book's odd line when others have the main line", () => {
    const e = { line: 24.5, books: [book({}), book({ book: "novig", line: 39.5, over: 264, edgeOver: 1.11 })] };
    expect(mainPrices(e, "over", o).map((b) => [b.book, b.line])).toEqual([["fanduel", 24.5]]);
  });
  it("skips thin prices and other people's books", () => {
    const e = { line: 24.5, books: [book({}), book({ book: "kalshi", over: 120, edgeOver: 0.9, liquidity: 3 }), book({ book: "bet365", over: 130, edgeOver: 1 })] };
    expect(mainPrices(e, "over", o).map((b) => b.book)).toEqual(["fanduel"]);
  });
  it("falls back to another line when none of your books has the main one", () => {
    const e = { line: 24.5, books: [book({ book: "bet365" }), book({ book: "novig", line: 39.5 })] };
    expect(mainPrices(e, "over", o)[0]).toMatchObject({ book: "novig", line: 39.5 });
  });
});

describe("injury tags", () => {
  const now = Date.parse("2026-12-26T18:00:00Z");
  it("keeps the newest status, however old, and drops Active players", () => {
    const r = injuriesByPlayer("NFL", [
      { id: "1", status: "Questionable", date: "2026-12-20T00:00Z", athlete: { id: "7" } },
      { id: "2", status: "Out", date: "2026-12-24T00:00Z", athlete: { id: "7" }, details: { type: "Knee", returnDate: "2027-01-03" } },
      { id: "3", status: "Out", date: "2026-11-01T00:00Z", athlete: { links: [{ href: "https://www.espn.com/nfl/player/_/id/8/x" }] } },
      { id: "4", status: "Questionable", date: "2026-12-20T00:00Z", athlete: { id: "9" } },
      { id: "5", status: "Active", date: "2026-12-25T00:00Z", athlete: { id: "9" } },
    ], now);
    expect(Object.keys(r).sort()).toEqual(["NFL-7", "NFL-8"]);
    expect(injuryText(r["NFL-7"])).toBe("Out, knee, back around Jan 3");
  });
});

describe("scheduled paper runs", () => {
  const now = Date.parse("2026-12-27T17:00:00Z"), min = 60_000;
  const held = (o: object) => ({ builtAt: now - 3 * 60 * min, fresh: false, starts: [new Date(now + 5 * 60 * min).toISOString()], ...o });
  it("doesn't spend credits on old odds until a game is close", () => {
    expect(shouldReadOdds(held({}), now)).toBe(false);
    expect(shouldReadOdds(held({ starts: [new Date(now - 30 * min).toISOString()] }), now)).toBe(false);
    expect(shouldReadOdds(held({ starts: [new Date(now + 45 * min).toISOString()] }), now)).toBe(true);
  });
  it("reads fresh odds, and pulls again after 12 hours or when nothing is saved", () => {
    expect(shouldReadOdds(held({ fresh: true }), now)).toBe(true);
    expect(shouldReadOdds(held({ builtAt: now - 13 * 60 * min }), now)).toBe(true);
    expect(shouldReadOdds(null, now)).toBe(true);
  });
});
