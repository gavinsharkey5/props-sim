import { describe, expect, it } from "vitest";
import { boardRows } from "@/lib/gameBoard";
import { bookLinesFrom, shownLines, splitLines } from "@/lib/gameLine";
import type { EvalProp } from "@/lib/evaluate";
import type { BookGameLine, BookPrice, Game } from "@/lib/types";

const KEYS = { dk: "draftkings", fd: "fanduel", px: "prophetx" };
const none = (_: string, p: number) => p;
const o = (name: string, price: number, point?: number, bet_limit?: number) => ({ name, price, point, bet_limit });
const from = (markets: { key: string; outcomes: ReturnType<typeof o>[] }[], key = "dk") => bookLinesFrom([{ key, last_update: "t", markets }], "Home", "Away", KEYS, none);

describe("one book's game prices", () => {
  it("keeps the away side first and the home team's spread", () => {
    const [l] = from([
      { key: "h2h", outcomes: [o("Home", -700), o("Away", 500)] },
      { key: "spreads", outcomes: [o("Home", -116, -10.5), o("Away", -104, 10.5)] },
      { key: "totals", outcomes: [o("Under", -112, 51.5), o("Over", -108, 51.5)] },
    ]);
    expect(l).toMatchObject({ book: "draftkings", ml: { a: 500, b: -700 }, spread: { point: -10.5, a: -104, b: -116 }, total: { point: 51.5, a: -108, b: -112 } });
  });
  it("picks an exchange's most even spread, at its best price with money behind it", () => {
    const [l] = from([{ key: "spreads", outcomes: [o("Away", 250, -3.5, 500), o("Home", -300, 3.5, 500), o("Away", -105, 3.5, 500), o("Away", 120, 3.5, 2), o("Home", -105, -3.5, 500)] }], "px");
    expect(l.spread).toMatchObject({ point: -3.5, a: -105, b: -105 });
  });
  it("leaves out placeholder prices and books we don't use", () => {
    expect(from([{ key: "h2h", outcomes: [o("Home", -99900), o("Away", -99900)] }])).toEqual([]);
    expect(from([{ key: "h2h", outcomes: [o("Home", -110)] }], "other")).toEqual([]);
  });
  it("handles a pick'em", () => {
    expect(Object.is(from([{ key: "spreads", outcomes: [o("Away", -110, 0), o("Home", -110, 0)] }])[0].spread!.point, 0)).toBe(true);
  });
  it("moves the prices off the game", () => {
    const lines = from([{ key: "h2h", outcomes: [o("Home", -110)] }]);
    const { games, gameLines } = splitLines([{ id: "g", lines } as Game, { id: "h" } as Game]);
    expect(games).toEqual([{ id: "g" }, { id: "h" }]);
    expect(gameLines).toEqual({ g: lines });
  });
});

describe("the line shown for a game", () => {
  const lines: BookGameLine[] = [
    { book: "draftkings", ml: { a: 130, b: -150 }, spread: { point: -2.5, a: -110, b: -110 }, total: { point: 47.5, a: -105, b: -115 } },
    { book: "fanduel", ml: { a: 135, b: -160 }, spread: { point: -2.5, a: -104, b: -118 }, total: { point: 48.5, a: -110, b: -110 } },
    { book: "prophetx", ml: { a: 150, b: -140, aMoney: 3, bMoney: 900 }, spread: { point: -3.5, a: -140, b: 120 } },
  ];
  const all = ["draftkings", "fanduel", "prophetx"];
  it("uses the spread most books post, never a better price at another number", () => {
    expect(shownLines(lines, all, 10).spread).toEqual({ point: -2.5, a: { book: "fanduel", odds: -104 }, b: { book: "draftkings", odds: -110 } });
  });
  it("breaks a tie with the more even total", () => expect(shownLines(lines, all, 10).total.point).toBe(48.5));
  it("skips prices with too little money", () => {
    expect(shownLines(lines, all, 10).ml).toMatchObject({ a: { book: "fanduel", odds: 135 }, b: { book: "prophetx", odds: -140 } });
  });
  it("shows one book's own numbers when asked", () => {
    expect(shownLines(lines, ["prophetx"], 10).spread).toMatchObject({ point: -3.5, b: { odds: 120 } });
    expect(shownLines(undefined, all, 10)).toEqual({ spread: { point: null }, ml: { point: null }, total: { point: null } });
  });
});

describe("player rows", () => {
  const px = (book: string, line: number, over: number | null, more: Partial<BookPrice> & { edgeOver?: number } = {}) => ({ book, line, over, under: null, ...more });
  const prop = (name: string, line: number, alt: boolean, books: ReturnType<typeof px>[], market = "rec_yds") =>
    ({ prop: { alt }, player: { id: name, name, pos: "WR" }, game: { id: "g", sport: "NFL" }, market: { key: market, label: market, binary: market === "anytime_td" }, line, books }) as unknown as EvalProp;
  const rows = (evals: EvalProp[], market = "rec_yds", books = ["fanduel", "draftkings"]) => boardRows(evals, market, books, 10).get("g") ?? [];

  it("lists round rungs and the main line, lowest first, each at its best price", () => {
    const [r] = rows([
      prop("A", 63.5, false, [px("fanduel", 63.5, -110), px("draftkings", 65.5, -105)]),
      prop("A", 49.5, true, [px("fanduel", 49.5, -400), px("draftkings", 49.5, -350)]),
      prop("A", 52.5, true, [px("draftkings", 52.5, -250)]),
      prop("A", 99.5, true, [px("fanduel", 99.5, 400)]),
    ]);
    expect(r.rungs.map((x) => [x.label, x.odds, x.book])).toEqual([["50+", -350, "draftkings"], ["o63.5", -110, "fanduel"], ["100+", 400, "fanduel"]]);
  });
  it("uses a book's own main line when it posts another number", () => {
    const evals = [prop("A", 63.5, false, [px("fanduel", 63.5, -110), px("draftkings", 65.5, -105)])];
    expect(rows(evals, "rec_yds", ["draftkings"])[0].rungs.map((x) => [x.label, x.main])).toEqual([["o65.5", true]]);
  });
  it("drops near-certain rungs and books not picked", () => {
    expect(rows([prop("A", 9.5, true, [px("fanduel", 9.5, -5000)]), prop("A", 19.5, true, [px("betmgm", 19.5, -300)])])).toEqual([]);
  });
  it("puts the biggest main line first, and the likeliest touchdown first", () => {
    expect(rows([prop("Low", 20.5, false, [px("fanduel", 20.5, -110)]), prop("High", 80.5, false, [px("fanduel", 80.5, -110)])]).map((r) => r.e.player.name)).toEqual(["High", "Low"]);
    expect(rows([prop("Long", 0.5, false, [px("fanduel", 0.5, 300)], "anytime_td"), prop("Short", 0.5, false, [px("fanduel", 0.5, -120)], "anytime_td")], "anytime_td").map((r) => [r.e.player.name, r.rungs[0].label])).toEqual([["Short", "Anytime"], ["Long", "Anytime"]]);
  });
  it("shows no edge where our fair odds were never checked", () => {
    const e = { ...prop("A", 39.5, true, [px("fanduel", 39.5, 200, { edgeOver: 0.6 })]), projection: 20 } as EvalProp;
    expect(rows([e])[0].rungs[0].edge).toBeNull();
    expect(rows([{ ...e, projection: 38 } as EvalProp])[0].rungs[0].edge).toBe(0.6);
  });
});
