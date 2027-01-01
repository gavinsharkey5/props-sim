import { describe, expect, it } from "vitest";
import { shortMoney, tooThin } from "@/lib/bookPrice";
import { bookLines, ladderRungs } from "@/lib/plays";
import { shownLines } from "@/lib/gameLine";
import { depthFor, depthOf, findEvent, gameKey, linesWithDepth, matchMarkets, moneyAt, withDepth, type PolyMarket } from "@/lib/polymarket";
import { withFee } from "@/lib/data/oddsapi";
import type { EvalProp } from "@/lib/evaluate";
import type { BookGameLine, Prop } from "@/lib/types";

const px = (value: string, qty: string) => ({ px: { value }, qty });
const book = { offers: [px("0.5000", "3360.7"), px("0.5200", "100")], bids: [px("0.4900", "0.16"), px("0.4700", "200")] };
const prop = (over: number | null, under: number | null, extra = {}): Prop => ({ id: "p1:rec_yds:9.5", playerId: "p1", gameId: "g", market: "rec_yds", line: 9.5, alt: false, books: [{ book: "polymarket", line: 9.5, over, under }, { book: "fanduel", line: 9.5, over: 100, under: -120 }], ...extra });
const even = withFee("polymarket", 100), no51 = withFee("polymarket", -104);

describe("money at Polymarket", () => {
  it("turns bids for yes into offers of no", () => {
    expect(depthOf(book, false)).toEqual({ over: [[0.5, 1680.35], [0.52, 52]], under: [[0.51, 0.0816], [0.53, 106]] });
    expect(depthOf(book, true).over[0][0]).toBe(0.51);
    expect(depthOf({}, false)).toEqual({ over: [], under: [] });
  });
  it("counts what's there at the shown price or better, even a few cents", () => {
    const d = depthOf(book, false);
    expect(moneyAt(d.over, even)).toBeCloseTo(1680.35);
    expect(moneyAt(d.under, no51)).toBeCloseTo(0.0816);
    expect(moneyAt(d.over, withFee("polymarket", -108))).toBeCloseTo(1732.35);
    expect(moneyAt(d.over, 120)).toBeUndefined(); // that price is gone
    expect(moneyAt(d.over, null)).toBeUndefined();
  });
  it("finds every 1 cent step's own price, and not the next one", () => {
    for (let c = 1; c < 100; c++) {
      const p = c / 100, shown = withFee("polymarket", p >= 0.5 ? Math.round((-100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p));
      expect(moneyAt([[p, 7]], shown), `${c}c`).toBe(7);
      if (c < 95) expect(moneyAt([[(c + 1) / 100, 7]], shown), `${c + 1}c at ${c}c`).toBeUndefined();
    }
  });
  it("fills in amounts without touching prices, other books or the original", () => {
    const p = prop(even, no51), [q] = withDepth([p], { g: { "p1:rec_yds:9.5": depthOf(book, false) } });
    expect(q.books[0]).toMatchObject({ over: even, under: no51 });
    expect(q.books[0].overMoney).toBeCloseTo(1680.35);
    expect(q.books[1]).toBe(p.books[1]);
    expect(p.books[0].overMoney).toBeUndefined();
    expect(withDepth([p], { other: {} })[0]).toBe(p);
  });
});

describe("matching", () => {
  const sides = (long: string, short: string) => [{ long: true, team: { name: long } }, { long: false, team: { name: short } }];
  const m = (slug: string, sportsMarketType: string, line?: number, playerName?: string, more = {}): PolyMarket => ({ slug, sportsMarketType, line, metadata: playerName ? { playerName } : null, ...more });
  const name = () => "Jack Endries Jr.";
  it("reads 10+ as over 9.5, for the right player and stat only", () => {
    const ms = [m("yes", "football_player_receiving_yards", 10, "Jack Endries"), m("line", "football_player_receiving_yards", 20, "Jack Endries"), m("stat", "football_player_rushing_yards", 10, "Jack Endries"), m("who", "football_player_receiving_yards", 10, "Chase Brown")];
    expect(matchMarkets(ms, [prop(100, 100)], name, undefined, "Bengals")).toEqual([{ key: "p1:rec_yds:9.5", slug: "yes", flip: false }]);
  });
  it("leaves a bet blank when two markets fit it, or the market is closed", () => {
    const a = m("a", "football_player_receiving_yards", 10, "Jack Endries");
    expect(matchMarkets([a, { ...a, slug: "b" }], [prop(100, 100)], name, undefined, "Bengals")).toEqual([]);
    expect(matchMarkets([{ ...a, closed: true }], [prop(100, 100)], name, undefined, "Bengals")).toEqual([]);
  });
  it("matches game lines from either team's side", () => {
    const lines: BookGameLine = { book: "polymarket", ml: { a: 100, b: -120 }, spread: { point: 10.5, a: 100, b: -120 }, total: { point: 44.5, a: 100, b: -120 } };
    const ms = [m("ml", "football_team_full_game_winner", undefined, undefined, { marketSides: sides("Baltimore Ravens", "Cincinnati Bengals") }),
      m("away", "football_team_full_game_spread", -10.5, undefined, { marketSides: sides("Baltimore Ravens", "Cincinnati Bengals") }),
      m("other", "football_team_full_game_spread", 10.5, undefined, { marketSides: sides("Baltimore Ravens", "Cincinnati Bengals") }),
      m("half", "football_team_first_half_total", 44.5), m("total", "football_team_full_game_total", 44.5)];
    expect(matchMarkets(ms, [], name, lines, "Cincinnati Bengals")).toEqual([{ key: "ml:0", slug: "ml", flip: false }, { key: "spread:10.5", slug: "away", flip: false }, { key: "total:44.5", slug: "total", flip: false }]);
    const home = m("home", "football_team_full_game_spread", 10.5, undefined, { marketSides: sides("Cincinnati Bengals", "Baltimore Ravens") });
    expect(matchMarkets([home], [], name, lines, "Cincinnati Bengals")).toEqual([{ key: "spread:10.5", slug: "home", flip: true }]);
  });
  it("finds the game by both teams and its start", () => {
    const ev = (slug: string, startTime: string) => ({ slug, startTime, markets: [{ slug: "x", marketSides: sides("Los Angeles Clippers", "Toronto Raptors") }] });
    const es = [ev("a", "2027-01-02T00:30:00Z"), ev("b", "2027-01-05T00:30:00Z")];
    expect(findEvent(es, "Toronto Raptors", "LA Clippers", "2027-01-05T00:40:00Z")?.slug).toBe("b");
    expect(findEvent(es, "Toronto Raptors", "Los Angeles Lakers", "2027-01-05T00:40:00Z")).toBeUndefined();
  });
});

describe("showing it", () => {
  it("writes small amounts in cents", () => {
    expect([0.004, 0.01, 0.0816, 0.99, 1.5].map(shortMoney)).toEqual(["<$0.01", "$0.01", "$0.08", "$0.99", "$1"]);
  });
  it("never changes which price is best", () => {
    expect(tooThin({ book: "polymarket", overMoney: 0.08 }, "over")).toBe(false);
    expect(tooThin({ book: "kalshi", overMoney: 0.08 }, "over")).toBe(true);
    const lines = { g: [{ book: "polymarket", ml: { a: 150, b: -170 } }, { book: "fanduel", ml: { a: 140, b: -160 } }] };
    const d = { g: { [gameKey("ml")]: { over: [[0.37, 0.5]] as [number, number][], under: [] } } };
    expect(shownLines(linesWithDepth(lines, d).g, ["polymarket", "fanduel"], 10).ml.a).toMatchObject({ book: "polymarket", odds: 150, money: 0.5 });
  });
  it("lists thin prices when asked, after the real ones", () => {
    const e = { line: 9.5, prop: { alt: false }, books: [{ book: "kalshi", line: 9.5, over: 212, under: -233, overMoney: 0.05, underMoney: 50, edgeOver: 0.9, edgeUnder: 0, pOver: 0.5, pUnder: 0.5 }, { book: "fanduel", line: 9.5, over: 110, under: -140, edgeOver: 0.1, edgeUnder: 0, pOver: 0.5, pUnder: 0.5 }] } as unknown as EvalProp;
    const o = { myBooks: ["kalshi", "fanduel"], minLiquidity: 10 };
    expect(ladderRungs([e], "over", 9.5, { ...o, thin: true })[0].prices.map((x) => [x.book, x.money])).toEqual([["fanduel", undefined], ["kalshi", 0.05]]);
    expect(bookLines(e, "over", { ...o, thin: true }).find((b) => b.book === "kalshi")).toMatchObject({ over: 212, overMoney: 0.05 });
    expect(bookLines(e, "over", o).find((b) => b.book === "kalshi")?.over).toBeNull();
  });
  it("lasts 2 minutes near the game and half an hour before that", () => {
    const now = Date.parse("2027-01-01T00:00:00Z");
    expect([depthFor("2027-01-01T01:00:00Z", now), depthFor("2027-01-03T00:00:00Z", now)]).toEqual([120_000, 1_800_000]);
  });
});
