import { describe, expect, it } from "vitest";
import { betterQuote, feeNote, isOldPrice, moneyOn, priceAge, shortMoney, tooThin } from "@/lib/bookPrice";
import { bookLines, ladderRungs, mainPrices } from "@/lib/plays";
import { evaluateProp, type EvalOptions, type EvalProp } from "@/lib/evaluate";
import { DEFAULT_SIM_SETTINGS } from "@/lib/sim";
import type { BookPrice, Prop } from "@/lib/types";
import type { SlateBase } from "@/lib/data/provider";

const now = Date.parse("2026-12-30T00:00:00Z"), ago = (min: number) => new Date(now - min * 60_000).toISOString();
// Andrew Wiggins 9.5 points on Kalshi, 2026-12-29: nothing left on the over, $1,998 on the under
const wiggins = { book: "kalshi", line: 9.5, over: 212, under: -233, overMoney: 0, underMoney: 1998 };

describe("money on each side", () => {
  it("is judged per side", () => {
    expect([tooThin(wiggins, "over"), tooThin(wiggins, "under")]).toEqual([true, false]);
    expect(tooThin({ overMoney: 40 }, "over", 50)).toBe(true);
  });
  it("lets books through that don't say, and reads older saved odds", () => {
    expect([moneyOn({}, "over"), tooThin({}, "over")]).toEqual([null, false]);
    expect(tooThin({ liquidity: 5 }, "under")).toBe(true);
  });
  it("prefers a slightly worse price with real money behind it", () => {
    expect(betterQuote({ price: 150, money: 2 }, { price: 140, money: 500 })).toBe(true);
    expect(betterQuote({ price: 140, money: 500 }, { price: 150, money: 2 })).toBe(false);
    expect(betterQuote({ price: 140, money: 500 }, { price: 150, money: 20 })).toBe(true);
    expect(betterQuote(null, { price: 100, money: 0 })).toBe(true);
    expect(betterQuote({ price: 100 }, { price: 110 })).toBe(true);
  });
});

describe("prices shown", () => {
  const books = [{ ...wiggins, edgeOver: 0.5, edgeUnder: 0, pOver: 0.4, pUnder: 0.6 }, { book: "fanduel", line: 9.5, over: 180, under: -240, edgeOver: 0.1, edgeUnder: -0.1, pOver: 0.4, pUnder: 0.6 }];
  const e = { line: 9.5, books, prop: { alt: false } } as unknown as EvalProp, o = { myBooks: ["kalshi", "fanduel"], minLiquidity: 10 };
  it("leave out only the side without money", () => {
    expect(mainPrices(e, "over", o).map((b) => b.book)).toEqual(["fanduel"]);
    expect(mainPrices(e, "under", o).map((b) => b.book)).toEqual(["kalshi", "fanduel"]);
    expect(ladderRungs([e], "over", 9.5, o)[0].prices.map((b) => b.book)).toEqual(["fanduel"]);
    expect(bookLines(e, "over", o).find((b) => b.book === "kalshi")).toMatchObject({ over: null, under: -233, edge: null });
    expect(bookLines(e, "under", o)[0]).toMatchObject({ book: "kalshi", edge: 0 });
  });
  it("never call it the best price or edge", () => {
    const team = (id: string) => ({ id, sport: "NBA", abbr: id, name: id, color: "", record: "" });
    const slate = { sport: "NBA", updatedAt: "", teams: { a: team("a"), b: team("b") }, players: { p: { id: "p", sport: "NBA", name: "Andrew Wiggins", teamId: "a", pos: "F" } }, games: [{ id: "g", sport: "NBA", homeId: "a", awayId: "b", start: ago(-60), spread: 0, total: 220, status: "pregame" }], logs: {}, dvp: {}, allowed: {}, dvpTeams: 30, currentSeason: 2027 } as unknown as SlateBase;
    const prop: Prop = { id: "x", playerId: "p", gameId: "g", market: "pts", line: 9.5, alt: false, books: [wiggins, { book: "fanduel", line: 9.5, over: 180, under: -240 }] as BookPrice[] };
    const opts: EvalOptions = { projections: { p: { values: { pts: 14 }, sds: {} } as never }, overrides: {}, sim: DEFAULT_SIM_SETTINGS, fairSource: "proj", projWeight: 1, sharpBooks: [], kellyFraction: 0.25 };
    const r = evaluateProp(slate, prop, opts)!;
    expect([r.best.over?.book, r.best.under?.book, r.sideEdge?.book, r.bestEdge?.book]).toEqual(["fanduel", "kalshi", "fanduel", "fanduel"]);
  });
});

describe("price age", () => {
  it("reads short", () => expect([0.5, 4, 65, 130].map((m) => priceAge(ago(m), now))).toEqual(["now", "4m", "65m", "2h"]));
  it("is blank when unknown", () => expect([priceAge(undefined, now), isOldPrice(undefined, ago(-60), now)]).toEqual(["", false]));
  it("is old sooner near the game", () => {
    expect([14, 16].map((m) => isOldPrice(ago(m), ago(-120), now))).toEqual([false, true]);
    expect([60, 76].map((m) => isOldPrice(ago(m), ago(-600), now))).toEqual([false, true]);
  });
});

describe("after fees label", () => {
  it("names only the books that add a fee", () => {
    expect(feeNote(["fanduel", "polymarket", "kalshi"])).toBe("Kalshi and Polymarket prices are after fees");
    expect(feeNote(["polymarket", "polymarket"])).toBe("Polymarket prices are after fees");
    expect(feeNote(["fanduel", "novig", "prophetx"])).toBe("");
  });
});

describe("money available beside a price", () => {
  it("is short and never rounds up", () => {
    expect([10, 85.9, 999.9, 1000, 1290, 9999, 48411].map(shortMoney)).toEqual(["$10", "$85", "$999", "$1k", "$1.2k", "$9.9k", "$48k"]);
  });
  it("follows the side of each price to the dropdown", () => {
    const books = [{ book: "kalshi", line: 9.5, over: 120, under: -130, overMoney: 40, underMoney: 900 }, { book: "fanduel", line: 9.5, over: 110, under: -120 }];
    const e = { line: 9.5, books, prop: { alt: false } } as unknown as EvalProp, o = { myBooks: ["kalshi", "fanduel"], minLiquidity: 10 };
    const by = Object.fromEntries(bookLines(e, "over", o).map((b) => [b.book, b]));
    expect(by.kalshi).toMatchObject({ overMoney: 40, underMoney: 900 });
    expect(by.fanduel.overMoney).toBeUndefined();
    expect(mainPrices(e, "under", o).map((b) => [b.book, b.money])).toEqual([["fanduel", undefined], ["kalshi", 900]]);
  });
});
