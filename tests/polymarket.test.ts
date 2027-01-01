import { describe, expect, it } from "vitest";
import { fullMoney, shortMoney } from "@/lib/bookPrice";
import { bookLines, ladderRungs } from "@/lib/plays";
import { depthOf, findEvent, matchMarkets, moneyAt, nextSlot, type PolyMarket } from "@/lib/polymarket";
import { withFee } from "@/lib/data/oddsapi";
import type { EvalProp } from "@/lib/evaluate";
import type { Prop } from "@/lib/types";

const px = (value: string, qty: string) => ({ px: { value }, qty });
const book = { offers: [px("0.5000", "3360.7"), px("0.5200", "100")], bids: [px("0.4900", "0.16"), px("0.4700", "200")] };
const prop: Prop = { id: "p1:rec_yds:9.5", playerId: "p1", gameId: "g", market: "rec_yds", line: 9.5, alt: false, books: [{ book: "polymarket", line: 9.5, over: 100, under: -120 }, { book: "fanduel", line: 12.5, over: 100, under: -120 }] };

describe("money at Polymarket", () => {
  const d = depthOf(book);
  it("turns bids for yes into offers of no", () => {
    expect(d).toEqual({ over: [[0.5, 1680.35], [0.52, 52]], under: [[0.51, 0.0816], [0.53, 106]] });
    expect(depthOf({})).toEqual({ over: [], under: [] });
  });
  it("counts what's there at the shown price or better, even a few cents", () => {
    expect(moneyAt(d.over, withFee("polymarket", 100))).toBeCloseTo(1680.35);
    expect(moneyAt(d.under, withFee("polymarket", -104))).toBeCloseTo(0.0816);
    expect(moneyAt(d.over, withFee("polymarket", -108))).toBeCloseTo(1732.35);
    expect(moneyAt(d.over, 120)).toBeUndefined(); // that price is gone
  });
  it("finds every 1 cent step's own price, and not the next one", () => {
    for (let c = 1; c < 100; c++) {
      const p = c / 100, shown = withFee("polymarket", p >= 0.5 ? Math.round((-100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p));
      expect(moneyAt([[p, 7]], shown), `${c}c`).toBe(7);
      if (c < 95) expect(moneyAt([[(c + 1) / 100, 7]], shown), `${c + 1}c at ${c}c`).toBeUndefined();
    }
  });
  it("never sends more than 5 requests in 10 seconds", () => {
    const sent: number[] = [];
    for (let i = 0, t = 0; i < 23; i++) { t = nextSlot(sent, t); sent.push(t); }
    expect(sent[4]).toBe(0);
    for (const t of sent) expect(sent.filter((x) => x >= t && x < t + 10_000).length).toBeLessThanOrEqual(5);
  });
});

describe("matching", () => {
  const m = (slug: string, sportsMarketType: string, line?: number, playerName?: string): PolyMarket => ({ slug, sportsMarketType, line, metadata: playerName ? { playerName } : null });
  const name = () => "Jack Endries Jr.", a = m("yes", "football_player_receiving_yards", 10, "Jack Endries");
  it("reads 10+ as over 9.5, for the right player and stat only", () => {
    const ms = [a, m("line", "football_player_receiving_yards", 20, "Jack Endries"), m("stat", "football_player_rushing_yards", 10, "Jack Endries"), m("who", "football_player_receiving_yards", 10, "Chase Brown"), m("game", "football_team_full_game_total", 9.5)];
    expect(matchMarkets(ms, [prop], name)).toEqual({ "p1:rec_yds:9.5": "yes" });
  });
  it("leaves a bet out when two markets fit it, or the market is closed", () => {
    expect(matchMarkets([a, { ...a, slug: "b" }], [prop], name)).toEqual({});
    expect(matchMarkets([{ ...a, closed: true }], [prop], name)).toEqual({});
  });
  it("finds the game by both teams and its start", () => {
    const ev = (slug: string, startTime: string) => ({ slug, startTime, markets: [{ slug: "x", marketSides: [{ team: { name: "Los Angeles Clippers" } }, { team: { name: "Toronto Raptors" } }] }] });
    const es = [ev("a", "2027-01-02T00:30:00Z"), ev("b", "2027-01-05T00:30:00Z")];
    expect(findEvent(es, "Toronto Raptors", "LA Clippers", "2027-01-05T00:40:00Z")?.slug).toBe("b");
    expect(findEvent(es, "Toronto Raptors", "Los Angeles Lakers", "2027-01-05T00:40:00Z")).toBeUndefined();
  });
});

describe("small amounts", () => {
  it("are written in cents", () => {
    expect([0.004, 0.01, 0.0816, 0.99, 1.5].map(shortMoney)).toEqual(["<$0.01", "$0.01", "$0.08", "$0.99", "$1"]);
    expect([0.0816, 1290.4].map(fullMoney)).toEqual(["$0.08", "$1,290"]);
  });
  it("stay in opened lists, after the real prices", () => {
    const e = { line: 9.5, prop: { alt: false }, books: [{ book: "kalshi", line: 9.5, over: 212, under: -233, overMoney: 0.05, underMoney: 50, edgeOver: 0.9, edgeUnder: 0, pOver: 0.5, pUnder: 0.5 }, { book: "fanduel", line: 9.5, over: 110, under: -140, edgeOver: 0.1, edgeUnder: 0, pOver: 0.5, pUnder: 0.5 }] } as unknown as EvalProp;
    const o = { myBooks: ["kalshi", "fanduel"], minLiquidity: 10 };
    expect(ladderRungs([e], "over", 9.5, { ...o, thin: true })[0].prices.map((x) => [x.book, x.money])).toEqual([["fanduel", undefined], ["kalshi", 0.05]]);
    expect(bookLines(e, "over", { ...o, thin: true }).map((b) => [b.book, b.over, b.overMoney])).toEqual([["fanduel", 110, undefined], ["kalshi", 212, 0.05]]);
    expect(bookLines(e, "over", o).find((b) => b.book === "kalshi")?.over).toBeNull();
  });
});
