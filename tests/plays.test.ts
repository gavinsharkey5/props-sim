import { describe, expect, it } from "vitest";
import { collectPlays, groupOf } from "@/components/PlaysList";
import { MARKET_BY_KEY } from "@/lib/markets";
import { ALT_RUNGS, bookLines, ladderRungs, mainPrices, rungOf } from "@/lib/plays";
import type { EvalBook, EvalProp } from "@/lib/evaluate";

const ev = (player: string, market: string, line: number, books: [string, number, number][], alt = false) =>
  ({
    prop: { id: `${player}-${market}-${line}`, alt }, player: { id: player, name: player }, team: { id: "t" }, opp: { id: "o" }, game: { id: "g" },
    market: MARKET_BY_KEY[market], side: "over", line,
    books: books.map(([book, odds, edge]) => ({ book, line, over: odds, under: -odds, edgeOver: edge, edgeUnder: -0.5, pOver: 0.5, pUnder: 0.5 })),
  }) as unknown as EvalProp;

describe("plays list", () => {
  const opts = { myBooks: ["dk", "fd"], floor: 0.25, alts: false };
  it("keeps only the best of overlapping markets, but keeps unrelated ones", () => {
    const plays = collectPlays([
      ev("a", "pts", 20.5, [["dk", 120, 0.22]]),
      ev("a", "pra", 30.5, [["dk", 130, 0.27], ["fd", 125, 0.26]]),
      ev("a", "pr", 25.5, [["dk", 130, 0.26]]),
      ev("a", "stl", 1.5, [["fd", 200, 0.3]]),
    ], opts);
    expect(plays.map((p) => p.e.market.key)).toEqual(["stl", "pra"]);
    expect(plays[1].books.map((b) => b.book)).toEqual(["dk", "fd"]);
  });
  it("shows the best bet that passes the filters, not nothing, when the best of a group doesn't", () => {
    const list = [ev("a", "pts", 20.5, [["dk", 120, 0.3]]), ev("a", "pra", 30.5, [["dk", 130, 0.4]])];
    expect(collectPlays(list, opts).map((p) => p.e.market.key)).toEqual(["pra"]);
    expect(collectPlays(list, { ...opts, keep: (e) => e.market.key !== "pra" }).map((p) => p.e.market.key)).toEqual(["pts"]);
  });
  it("respects the floor and the user's books", () => {
    const plays = collectPlays([ev("b", "reb", 8.5, [["mgm", 150, 0.4], ["dk", 110, 0.2]])], opts);
    expect(plays).toHaveLength(0);
  });
  it("skips alt lines unless asked", () => {
    const list = [ev("c", "ast", 9.5, [["dk", 300, 0.4]], true)];
    expect(collectPlays(list, opts)).toHaveLength(0);
    expect(collectPlays(list, { ...opts, alts: true })).toHaveLength(1);
  });
  it("labels an alt with its main line (Morez Johnson P+A o14.5 +200, main 11.5)", () => {
    const plays = collectPlays([ev("m", "pa", 11.5, [["fd", -122, -0.2]]), ev("m", "pa", 14.5, [["dk", 200, 0.364]], true)], { ...opts, alts: true });
    expect(plays).toHaveLength(1);
    expect(plays[0]).toMatchObject({ line: 14.5, main: 11.5 });
  });
  it("alt-only list leaves the main line to the main list, and caps alt odds", () => {
    const list = [ev("m", "pa", 11.5, [["fd", 110, 0.3]]), ev("m", "pa", 14.5, [["dk", 200, 0.364]], true), ev("m", "pa", 19.5, [["dk", 900, 0.8]], true)];
    expect(collectPlays(list, opts).map((p) => p.line)).toEqual([11.5]);
    expect(collectPlays(list, { ...opts, altsOnly: true, maxOdds: 400 }).map((p) => p.line)).toEqual([14.5]);
  });
  it("shows a listed alt at its best price, even past the alt limit (Saddiq Bey o5.5: +400 and +450)", () => {
    const alt = { ...opts, altsOnly: true, lineMax: 400 };
    const main = ev("q", "reb", 3.5, [["dk", -110, 0]]);
    const [pl] = collectPlays([main, ev("q", "reb", 5.5, [["dk", 400, 0.289], ["fd", 450, 0.417]], true)], alt);
    expect(pl).toMatchObject({ line: 5.5, edge: 0.417 });
    expect(pl.books.map((b) => b.odds)).toEqual([450, 400]);
    // the two prices can sit on different props for the same line
    const split = collectPlays([main, ev("q", "reb", 5.5, [["dk", 400, 0.289]], true), ev("q", "reb", 5.5, [["fd", 450, 0.417]], true)], alt);
    expect(split.map((p) => p.books.map((b) => b.odds))).toEqual([[450, 400]]);
    // every price past the limit: still hidden
    expect(collectPlays([main, ev("q", "reb", 7.5, [["dk", 900, 0.8]], true)], alt)).toHaveLength(0);
    // Longest Odds stays a hard limit
    expect(collectPlays([main, ev("q", "reb", 5.5, [["dk", 400, 0.289], ["fd", 450, 0.417]], true)], { ...alt, maxOdds: 400 })[0].books.map((b) => b.odds)).toEqual([400]);
  });
  it("lists NBA alts up to 2 rungs from the main line, using a closer one when the best edge is further (Siakam 9.5, main 5.5)", () => {
    const main = ev("s", "reb", 5.5, [["fd", -110, 0]]), far = ev("s", "reb", 9.5, [["dk", 1000, 5.3]], true);
    const alt = { ...opts, altsOnly: true, maxRungs: ALT_RUNGS.NBA };
    expect(collectPlays([main, far], alt)).toHaveLength(0);
    expect(collectPlays([main, far, ev("s", "reb", 8.5, [["dk", 630, 0.42]], true), ev("s", "reb", 7.5, [["dk", 360, 0.27]], true)], alt).map((p) => p.line)).toEqual([7.5]);
    expect(collectPlays([ev("s", "reb", 7.5, [["dk", 360, 0.27]], true)], alt)).toHaveLength(0); // no main line to measure from
    expect(collectPlays([main, far], { ...alt, maxRungs: undefined })).toHaveLength(1);
  });
  it("keeps the 3rd rung for football", () => {
    const list = [ev("w", "rec_yds", 45.5, [["dk", -110, 0]]), ev("w", "rec_yds", 74.5, [["dk", 400, 0.4]], true), ev("w", "rec_yds", 84.5, [["dk", 700, 0.9]], true)];
    expect(collectPlays(list, { ...opts, altsOnly: true, maxRungs: ALT_RUNGS.NFL }).map((p) => p.line)).toEqual([74.5]);
  });
  it("counts rungs by stat, both ways from the main line", () => {
    expect([rungOf("reb", 6.5, 5.5), rungOf("reb", 2.5, 5.5), rungOf("pts", 24.5, 18.5)]).toEqual([1, 3, 6]);
    expect([rungOf("rec_yds", 49.5, 45.5), rungOf("rush_yds", 74.5, 45.5), rungOf("rush_yds", 79.5, 45.5), rungOf("pass_yds", 299.5, 230.5)]).toEqual([1, 3, 4, 3]);
  });
  it("can require the projection on the bet's side, and a liquidity minimum", () => {
    const over = { ...ev("p", "pts", 20.5, [["dk", 120, 0.3]]), projection: 18 } as EvalProp;
    expect(collectPlays([over], opts)).toHaveLength(1);
    expect(collectPlays([over], { ...opts, requireAgree: true })).toHaveLength(0);
    expect(collectPlays([{ ...over, projection: 24 } as EvalProp], { ...opts, requireAgree: true })).toHaveLength(1);
    const thin = ev("r", "pts", 20.5, [["dk", 120, 0.3]]);
    thin.books[0].liquidity = 40;
    expect(collectPlays([thin], opts)).toHaveLength(1);
    expect(collectPlays([thin], { ...opts, minLiquidity: 50 })).toHaveLength(0);
  });
  it("★ keeps only your stars' overs, even when the under has the bigger edge", () => {
    const both = ev("s", "rec_yds", 49.5, [["dk", 200, 0.3]], true);
    both.books[0].edgeUnder = 0.6;
    const list = [both, ev("x", "rec_yds", 59.5, [["dk", 200, 0.5]], true)];
    const alt = { ...opts, altsOnly: true };
    expect(collectPlays(list, alt).map((p) => `${p.e.player.id} ${p.side}`)).toEqual(["s under", "x over"]);
    expect(collectPlays(list, { ...alt, overStars: (_, id) => id === "s" }).map((p) => `${p.e.player.id} ${p.side}`)).toEqual(["s over"]);
  });
  it("adds Anytime TD Yes at its own floor only when asked, and never the No side", () => {
    const atd = ev("d", "anytime_td", 0.5, [["dk", 250, 0.05]]);
    expect(collectPlays([atd], opts)).toHaveLength(0);
    const plays = collectPlays([atd, ev("d", "rec_yds", 40.5, [["fd", -110, 0.3]])], { ...opts, atdFloor: 0.01, maxOdds: 200 });
    expect(plays.map((p) => `${p.e.market.key}|${p.side}`).sort()).toEqual(["anytime_td|over", "rec_yds|over"]);
  });
  it("groups rush yds/attempts, rec yds/receptions and pass yds/completions; ATD stands alone", () => {
    const plays = collectPlays([
      ev("e", "rush_yds", 60.5, [["dk", -110, 0.3]]), ev("e", "rush_att", 14.5, [["dk", -110, 0.4]]),
      ev("e", "rec_yds", 20.5, [["dk", -110, 0.35]]), ev("e", "rec", 2.5, [["dk", -110, 0.26]]),
      ev("q", "pass_yds", 230.5, [["dk", -110, 0.26]]), ev("q", "pass_cmp", 21.5, [["dk", -110, 0.27]]),
      ev("e", "anytime_td", 0.5, [["dk", 150, 0.05]]),
    ], { ...opts, atdFloor: 0.01 });
    expect(plays.map((p) => p.e.market.key).sort()).toEqual(["anytime_td", "pass_cmp", "rec_yds", "rush_att"]);
  });
});

describe("one bet per group (Top Plays side panel)", () => {
  it("keeps Josh Allen's best of Rush Attempts and Rush Yards, and his other bets", async () => {
    const { oneBetPerGroup } = await import("@/lib/plays");
    const rows = [
      { e: ev("allen", "rush_att", 7.5, []), edge: 0.383 },
      { e: ev("allen", "rush_yds", 41.5, []), edge: 0.27 },
      { e: ev("allen", "anytime_td", 0.5, []), edge: 0.3 },
      { e: ev("davis", "rush_yds", 1.5, []), edge: 0.258 },
    ];
    expect(oneBetPerGroup(rows).map((r) => `${r.e.player.id}:${r.e.market.key}`)).toEqual(["allen:rush_att", "allen:anytime_td", "davis:rush_yds"]);
  });
});

describe("plays market groups", () => {
  it("puts each football market in one group", () => {
    expect(["pass_yds", "pass_cmp", "pass_rush_yds"].map(groupOf)).toEqual(["pass", "pass", "pass"]);
    expect(["rush_yds", "rush_att", "rush_rec_yds"].map(groupOf)).toEqual(["rush", "rush", "rush"]);
    expect(["rec", "rec_yds", "rec_long"].map(groupOf)).toEqual(["rec", "rec", "rec"]);
    expect(groupOf("anytime_td")).toBe("td");
    expect(["pts", "reb", "ast", "fg3m"].map(groupOf)).toEqual(["pts", "reb", "ast", "threes"]);
    expect(["pra", "pr", "pa", "ra"].map(groupOf)).toEqual(["combos", "combos", "combos", "combos"]);
    expect(["stl", "blk", "sb", "tov"].map(groupOf)).toEqual(["defense", "defense", "defense", "defense"]);
    expect(["fga", "ftm", "q1pts", "dd", "td"].map(groupOf)).toEqual(["other", "other", "other", "other", "other"]);
    expect(["first_td", "two_td", "kick_pts"].map(groupOf)).toEqual(["other", "other", "other"]);
  });
});

describe("bookLines", () => {
  const book = (b: Partial<EvalBook>): EvalBook => ({ book: "fanduel", line: 24.5, over: -110, under: -110, edgeOver: 0.5, edgeUnder: -0.5, pOver: 0.8, pUnder: 0.2, ...b }) as EvalBook;
  const o = { myBooks: ["fanduel", "novig", "kalshi", "draftkings"], minLiquidity: 10 };
  it("lists main-line books first, best edge first, then books on another number", () => {
    const e = { line: 24.5, books: [book({ book: "novig", line: 39.5, edgeOver: 1.1 }), book({ edgeOver: 0.5 }), book({ book: "draftkings", over: -106, edgeOver: 0.6 })] };
    expect(bookLines(e, "over", o).map((b) => [b.book, b.line, b.edge])).toEqual([["draftkings", 24.5, 0.6], ["fanduel", 24.5, 0.5], ["novig", 39.5, 1.1]]);
    expect(bookLines(e, "under", o)[0].edge).toBe(-0.5);
  });
  it("shows a book once, at its line closest to the main one", () => {
    const e = { line: 24.5, books: [book({ line: 39.5 }), book({ line: 25.5 }), book({ line: 30.5 })] };
    expect(bookLines(e, "over", o).map((b) => b.line)).toEqual([25.5]);
  });
  it("leaves out alt prices far from the other books, and uses the book's real main line when it has one", () => {
    const e = { line: 24.5, books: [book({}), book({ book: "draftkings", over: -325, altFill: true }), book({ book: "novig", over: -300, altFill: true }), book({ book: "novig", line: 26.5 })] };
    expect(bookLines(e, "over", o).map((b) => [b.book, b.line, b.over])).toEqual([["fanduel", 24.5, -110], ["novig", 26.5, -110]]);
  });
  it("keeps a filled-in alt price that is near the other books, unless the book has its own main line", () => {
    const e = { line: 24.5, books: [book({ book: "kalshi", over: -115, under: -105, altFill: true, edgeOver: 0.4 }), book({ book: "novig", over: -112, altFill: true }), book({}), book({ book: "novig", line: 26.5 })] };
    expect(bookLines(e, "over", o).map((b) => [b.book, b.line, b.over])).toEqual([["fanduel", 24.5, -110], ["kalshi", 24.5, -115], ["novig", 26.5, -110]]);
  });
  it("judges a filled-in alt price on both sides, and drops it when no other book has the main line", () => {
    const fill = book({ book: "kalshi", over: -110, under: 300, altFill: true });
    expect(bookLines({ line: 24.5, books: [book({}), fill] }, "over", o).map((b) => b.book)).toEqual(["fanduel"]);
    expect(bookLines({ line: 24.5, books: [book({ line: 25.5 }), book({ book: "kalshi", altFill: true })] }, "over", o).map((b) => b.book)).toEqual(["fanduel"]);
  });
  it("keeps normal filled-in alt prices when the one real main price is the odd one out", () => {
    const e = { line: 24.5, books: [book({ over: -2000 }), book({ book: "draftkings", over: -130, altFill: true }), book({ book: "novig", over: -130, altFill: true }), book({ book: "kalshi", over: -140, altFill: true })] };
    expect(bookLines(e, "over", o)).toHaveLength(4);
  });
  it("skips thin prices, hidden books and empty quotes, and keeps one-sided ones", () => {
    const e = { line: 24.5, books: [book({ book: "kalshi", liquidity: 3 }), book({ book: "bet365" }), book({ book: "novig", over: null, under: null }), book({ under: null })] };
    expect(bookLines(e, "under", o)).toMatchObject([{ book: "fanduel", over: -110, under: null }]);
  });
});

describe("ladderRungs", () => {
  const o = { myBooks: ["dk", "fd"], minLiquidity: 10 };
  const evals = [
    ev("a", "rush_yds", 24.5, [["dk", -110, 0.1], ["fd", -105, 0.12], ["other", 500, 2]]),
    ev("a", "rush_yds", 39.5, [["fd", 260, 0.9], ["dk", 265, 1.1]], true),
    ev("a", "rush_yds", 14.5, [["dk", -300, 0.05]], true),
  ];
  it("runs from the main line toward longer odds, best price first, at your books", () => {
    expect(ladderRungs(evals, "over", 39.5, o).map((r) => [r.line, r.prices.map((x) => x.book)])).toEqual([[24.5, ["fd", "dk"]], [39.5, ["dk", "fd"]]]);
    expect(ladderRungs(evals, "under", 14.5, o).map((r) => r.line)).toEqual([24.5, 14.5]);
  });
  it("starts at the row's own line when it is on the short side, and keeps each price's own prop", () => {
    const r = ladderRungs(evals, "over", 14.5, o);
    expect(r.map((x) => x.line)).toEqual([14.5, 24.5, 39.5]);
    expect(r[2].prices[0].e.prop.id).toBe("a-rush_yds-39.5");
  });
  it("lists a book once per rung, at its better price", () => {
    const r = ladderRungs([...evals, ev("a", "rush_yds", 39.5, [["dk", 280, 1.2]], true)], "over", 39.5, o);
    expect(r[1].prices.map((x) => [x.book, x.odds])).toEqual([["dk", 280], ["fd", 260]]);
  });
});

describe("a book's own line close to the main line", () => {
  // Justice Hill, 12/31: most books 19.5, DraftKings 20.5 with the bigger edge on the under
  const hill = (dkLine = 20.5, dkEdge = 0.276) => ({
    prop: { id: "hill-rec_yds-19.5", alt: false }, player: { id: "hill", name: "Justice Hill" }, team: { id: "t" }, opp: { id: "o" }, game: { id: "g" },
    market: MARKET_BY_KEY.rec_yds, side: "under", line: 19.5,
    books: ([["novig", 19.5, -104, 0.265], ["caesars", 19.5, -110, 0.231], ["dk", dkLine, -109, dkEdge]] as const)
      .map(([book, line, under, edgeUnder]) => ({ book, line, over: -115, under, edgeOver: -0.3, edgeUnder, pOver: 0.35, pUnder: 0.65 })),
  }) as unknown as EvalProp;
  const o = { myBooks: ["novig", "caesars", "dk"], floor: 0.25, alts: false, ownLines: true };
  const at = (e: EvalProp, x = {}) => collectPlays([e], { ...o, ...x }).map((p) => [p.line, p.books[0].book, p.own]);
  it("shows the higher edge, and doesn't repeat it as an alt line", () => {
    expect(at(hill())).toEqual([[20.5, "dk", true]]);
    expect(at(hill(), { altsOnly: true })).toEqual([]);
  });
  it("keeps the main line when its edge is higher", () => expect(at(hill(20.5, 0.26))).toEqual([[19.5, "novig", undefined]]));
  it("leaves a line far from the others as an alt", () => {
    expect(at(hill(34.5, 0.6))).toEqual([[19.5, "novig", undefined]]);
    expect(at(hill(34.5, 0.6), { altsOnly: true })).toEqual([[34.5, "dk", undefined]]);
  });
  it("changes nothing for Paper Trades, which leaves the option off", () => {
    expect(at(hill(), { ownLines: false })).toEqual([[19.5, "novig", undefined]]);
    expect(at(hill(), { ownLines: false, altsOnly: true })).toEqual([[20.5, "dk", undefined]]);
  });
  it("lists an alt price at that number only when it beats the book's own", () => {
    const alt = (edge: number) => ({ ...hill(), prop: { id: "x", alt: true }, line: 20.5, books: [{ book: "caesars", line: 20.5, over: -120, under: 100, edgeOver: -0.3, edgeUnder: edge, pOver: 0.35, pUnder: 0.65 }] }) as unknown as EvalProp;
    const lines = (edge: number) => collectPlays([hill(), alt(edge)], { ...o, altsOnly: true }).map((p) => p.books[0].book);
    expect(lines(0.26)).toEqual([]);
    expect(lines(0.35)).toEqual(["caesars"]);
  });
  it("skips a book's closer line when nobody can really bet it", () => {
    // Quentin Grimes, 12/31: ProphetX 2.5 had $4 behind it, its 3.5 had $35
    const grimes = (money: number) => ({
      ...hill(), prop: { id: "grimes-reb-2.5", alt: false }, market: MARKET_BY_KEY.reb, line: 2.5,
      books: [["dk", 2.5, -111, 0.299, undefined], ["prophetx", 2.5, -123, 0.24, money], ["prophetx", 3.5, 178, 0.405, 35]]
        .map(([book, line, over, edgeOver, m]) => ({ book, line, over, under: -110, edgeOver, edgeUnder: -0.3, pOver: 0.6, pUnder: 0.4, overMoney: m, underMoney: m })),
    }) as unknown as EvalProp;
    const x = { myBooks: ["dk", "prophetx"] }, q = { ...x, minLiquidity: 10 };
    expect(at(grimes(4), x)).toEqual([[3.5, "prophetx", true]]);
    expect(at(grimes(50), x)).toEqual([[2.5, "dk", undefined]]);
    for (const m of [4, 50]) expect(mainPrices(grimes(m), "over", q)[0].book).toBe(bookLines(grimes(m), "over", q)[0].book);
  });
  it("Player Cards and the dropdown lead with the same price", () => {
    const q = { myBooks: o.myBooks, minLiquidity: 10 };
    expect(mainPrices(hill(), "under", q)[0]).toMatchObject({ book: "dk", line: 20.5 });
    expect(bookLines(hill(), "under", q).map((b) => b.book)).toEqual(["dk", "novig", "caesars"]);
    expect(bookLines(hill(34.5, 0.6), "under", q).map((b) => b.book)).toEqual(["novig", "caesars", "dk"]);
  });
});
