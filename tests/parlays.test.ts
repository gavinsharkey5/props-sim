import { describe, expect, it } from "vitest";
import { buildParlays, DEFAULT_PARLAY } from "@/components/ParlayBoard";
import type { EvalProp } from "@/lib/evaluate";

const leg = (id: string, game: string, books: { book: string; over: number; p: number }[]) => ({
  market: { key: "anytime_td" }, prop: { alt: false }, player: { id, name: id, pos: "WR" }, team: { id: `t${id}` }, opp: { id: "o" },
  game: { id: game, homeId: "h" },
  books: books.map((b) => ({ book: b.book, line: 0.5, over: b.over, pOver: b.p, edgeOver: b.p * (b.over > 0 ? b.over / 100 + 1 : 100 / -b.over + 1) - 1 })),
}) as unknown as EvalProp;

describe("ATD parlays", () => {
  const evals = [
    leg("A", "g1", [{ book: "draftkings", over: 200, p: 0.4 }, { book: "fanduel", over: 180, p: 0.4 }]),
    leg("B", "g2", [{ book: "draftkings", over: 150, p: 0.45 }, { book: "kalshi", over: 300, p: 0.45 }]),
    leg("C", "g1", [{ book: "draftkings", over: 300, p: 0.3 }]),
  ];
  it("prices a 2-leg parlay at one book", () => {
    const out = buildParlays(evals, ["draftkings", "fanduel", "kalshi"], { ...DEFAULT_PARLAY, minEv: 0, minHit: 0 });
    const ab = out.find((x) => x.legs.map((l) => l.e.player.id).sort().join() === "A,B")!;
    expect(ab.book).toBe("draftkings");
    expect(ab.p).toBeCloseTo(0.18, 6);
    expect(ab.dec).toBeCloseTo(3 * 2.5, 6);
    expect(ab.ev).toBeCloseTo(0.18 * 7.5 - 1, 6);
  });
  it("skips exchanges and same-game pairs by default", () => {
    const out = buildParlays(evals, ["draftkings", "fanduel", "kalshi"], { ...DEFAULT_PARLAY, minEv: 0, minHit: 0 });
    expect(out.some((x) => x.book === "kalshi")).toBe(false);
    expect(out.some((x) => x.sameGame)).toBe(false);
    const sg = buildParlays(evals, ["draftkings"], { ...DEFAULT_PARLAY, minEv: 0, minHit: 0, sameGame: true });
    expect(sg.some((x) => x.sameGame)).toBe(true);
  });
});

describe("ladder parlays", () => {
  it("builds 4-leg parlays, one leg per player", async () => {
    const { combineParlays, DEFAULT_LADDER_PARLAY } = await import("@/components/ParlayBoard");
    const mk = (id: string, game: string, p: number, odds: number) => ({
      e: { player: { id }, game: { id: game } } as unknown as EvalProp, label: `o50.5 ${id}`, book: "draftkings", odds, p,
      edge: p * (odds > 0 ? odds / 100 + 1 : 100 / -odds + 1) - 1,
    });
    const pool = [mk("A", "g1", 0.6, 100), mk("A", "g1", 0.45, 160), mk("B", "g2", 0.55, 110), mk("C", "g3", 0.5, 130), mk("D", "g4", 0.5, 125), mk("E", "g5", 0.4, 180)];
    const out = combineParlays(pool, ["draftkings"], { ...DEFAULT_LADDER_PARLAY, legs: 4, minHit: 0, minEv: 0 });
    expect(out.length).toBeGreaterThan(0);
    for (const x of out) {
      expect(x.legs).toHaveLength(4);
      expect(new Set(x.legs.map((l) => l.e.player.id)).size).toBe(4);
      expect(x.p).toBeCloseTo(x.legs.reduce((a, l) => a * l.p, 1), 9);
    }
  });
});

describe("star lists", () => {
  it("matches names loosely", async () => {
    const { isStar } = await import("@/lib/stars");
    expect(isStar("NFL", "Ja'Marr Chase")).toBe(true);
    expect(isStar("NFL", "JaMarr Chase")).toBe(true);
    expect(isStar("NFL", "Kenneth Walker III")).toBe(true);
    expect(isStar("NFL", "Mark Andrews")).toBe(false);
    expect(isStar("NFL", "Rhamondre Stevenson")).toBe(false);
  });
  it("has the NBA list, with or without accents and suffixes", async () => {
    const { isStar, hasStarList, NBA_STARS } = await import("@/lib/stars");
    expect(Object.values(NBA_STARS).flat()).toHaveLength(46);
    for (const n of ["Nikola Jokić", "Luka Dončić", "Alperen Şengün", "Darius Acuff", "Michael Porter Jr.", "Paul George", "Julius Randle"]) expect(isStar("NBA", n)).toBe(true);
    for (const n of ["Evan Mobley", "Ja Morant", "Trae Young", "James Harden", "Josh Allen"]) expect(isStar("NBA", n)).toBe(false);
    expect(hasStarList("NBA")).toBe(true);
    expect(hasStarList("CFB")).toBe(false);
  });
});

describe("Build: every player with a line", () => {
  const mk = (id: string, books: object[], over: object = {}) => ({
    market: { key: "rec", label: "Receptions", short: "REC", model: { type: "single" } }, prop: { alt: false },
    player: { id, name: id, pos: "WR", sport: "NFL" }, team: { id: "t" }, opp: { id: "o" }, game: { id: "g", homeId: "h" }, line: 2.5, books, ...over,
  }) as unknown as EvalProp;
  it("lists players without a projection, with the chance taken from the books", async () => {
    const { unpricedLegs } = await import("@/components/ParlayBoard");
    const two = mk("A", [{ book: "draftkings", line: 2.5, over: -110, under: -110 }, { book: "fanduel", line: 2.5, over: 120 }]);
    const one = mk("B", [{ book: "draftkings", line: 3.5, over: 300 }]);
    const priced = mk("C", [{ book: "draftkings", line: 2.5, over: -110, under: -110, pOver: 0.6, pUnder: 0.4 }]);
    const dst = mk("New Orleans Saints D/ST", [{ book: "draftkings", line: 0.5, over: 300 }]);
    const legs = unpricedLegs([two, one, priced, dst], (b) => b.book !== "kalshi", new Map());
    expect(legs.map((l) => `${l.e.player.id} ${l.label} ${l.book}`)).toEqual(["A o2.5 REC draftkings", "A o2.5 REC fanduel", "A u2.5 REC draftkings", "B o3.5 REC draftkings"]);
    expect(legs[1].p).toBeCloseTo(0.5, 9);
    expect(legs[3].p).toBeCloseTo(0.25, 9);
    expect(legs.every((l) => l.est)).toBe(true);
  });
  it("keeps them out unless legs without an edge are allowed", async () => {
    const { legOk, DEFAULT_LADDER_PARLAY } = await import("@/components/ParlayBoard");
    const l = { e: mk("A", []), label: "o2.5 REC", book: "draftkings", odds: -110, p: 0.5, edge: 0, est: true };
    expect(legOk(l, ["draftkings"], DEFAULT_LADDER_PARLAY)).toBe(false);
    expect(legOk(l, ["draftkings"], DEFAULT_LADDER_PARLAY, undefined, true)).toBe(true);
  });
});

describe("Build: short names on phones", () => {
  it("puts the line and a short market name together", async () => {
    const { phoneText } = await import("@/components/ParlayBuilder");
    const { MARKET_BY_KEY } = await import("@/lib/markets");
    const t = (key: string, label: string) => phoneText({ e: { market: MARKET_BY_KEY[key] } as unknown as EvalProp, label, book: "draftkings", odds: 100, p: 0.5, edge: 0 });
    expect(["rush_yds", "rec_yds", "rec", "pass_yds", "pass_cmp", "rush_att"].map((k) => t(k, "o14.5 X"))).toEqual(
      ["o14.5 Rush Yds", "o14.5 Rec Yds", "o14.5 Recs", "o14.5 Pass Yds", "o14.5 Pass Comp", "o14.5 Rush Att"]);
    expect(t("anytime_td", "Anytime TD")).toBe("ATD");
    expect(t("pra", "u30.5 PRA")).toBe("u30.5 PRA");
  });
});

describe("Build: headshot link", () => {
  it("opens the player's game log for that market, line and side, with a way back", async () => {
    const { gameLogHref } = await import("@/components/ParlayBuilder");
    const l = { e: { player: { id: "NFL-1" }, market: { key: "rec" } } as unknown as EvalProp, label: "u2.5 REC", book: "draftkings", odds: 100, p: 0.5, edge: 0 };
    expect(gameLogHref(l)).toBe("/player/NFL-1?market=rec&line=2.5&side=under&from=build");
  });
});

describe("Build: yardage ladders go all the way up", () => {
  const leg = (key: string, label: string, side: "over" | "under", p: number, player = "a") =>
    ({ e: { player: { id: player }, market: { key } }, label, side, p, edge: -0.1, odds: 200, book: "draftkings" }) as never;
  it("adds yardage overs under the minimum hit chance, as rungs only", async () => {
    const { builderLegs, DEFAULT_LADDER_PARLAY } = await import("@/components/ParlayBoard");
    const from = [
      leg("rec_yds", "o49.5", "over", 0.5), leg("rec_yds", "o119.5", "over", 0.03), leg("rec_yds", "u9.5", "under", 0.05),
      leg("rec", "o9.5", "over", 0.03), leg("rush_yds", "o119.5", "over", 0.02, "b"),
    ];
    const out = builderLegs(from, ["draftkings"], DEFAULT_LADDER_PARLAY, undefined, true);
    expect(out.map((l) => [l.label, !!l.long])).toEqual([["o49.5", false], ["o119.5", true]]);
  });
});

describe("Star filter", () => {
  it("keeps only your stars, and only their overs", async () => {
    const { legOk, DEFAULT_LADDER_PARLAY } = await import("@/components/ParlayBoard");
    const mk = (id: string, label: string, side?: "over" | "under") => ({ e: { player: { id } } as unknown as EvalProp, label, side, book: "draftkings", odds: 110, p: 0.55, edge: 0.1 });
    const ok = (l: ReturnType<typeof mk>, on: boolean, stars?: Set<string>) => legOk(l, ["draftkings"], { ...DEFAULT_LADDER_PARLAY, starsOnly: on }, stars);
    const stars = new Set(["A"]);
    for (const l of [mk("A", "o2.5 REC"), mk("A", "Anytime TD"), mk("A", "Anytime TD Yes"), mk("A", "o2.5 REC", "over")]) expect(ok(l, true, stars)).toBe(true);
    for (const l of [mk("A", "u2.5 REC"), mk("A", "Anytime TD No"), mk("A", "u2.5 REC", "under"), mk("B", "o2.5 REC")]) {
      expect(ok(l, true, stars)).toBe(false);
      expect(ok(l, false, stars)).toBe(true);
      expect(ok(l, true)).toBe(true); // no star list for this sport
    }
  });
});

describe("Build: searching a name", () => {
  const leg = (player: string, key: string, label: string, edge = -0.1, p = 0.5, book = "draftkings") =>
    ({ e: { player: { id: player }, market: { key } }, label, side: label[0] === "u" ? "under" : "over", p, edge, odds: 100, book }) as never;
  const ids = (ls: { e: { player: { id: string } }; label: string }[]) => ls.map((l) => `${l.e.player.id} ${l.label}`);
  it("finds players hidden by the star filter, with or without an edge", async () => {
    const { builderLegs, hiddenLegs, DEFAULT_LADDER_PARLAY } = await import("@/components/ParlayBoard");
    const pr = { ...DEFAULT_LADDER_PARLAY, starsOnly: true }; // how a new phone starts
    const found = [leg("star", "rec", "o2.5", 0.1), leg("star", "rec", "u2.5"), leg("ridley", "rec", "o2.5"), leg("ridley", "rec", "u2.5", 0.1), leg("ridley", "rec", "o1.5", 0.1, 0.5, "notmine")];
    const shown = builderLegs(found, ["draftkings"], pr, new Set(["star"]));
    expect(ids(shown)).toEqual(["star o2.5"]);
    expect(ids(hiddenLegs(found, shown, ["draftkings"], pr))).toEqual(["ridley o2.5", "ridley u2.5"]);
  });
  it("adds a listed player's missing markets, and long shots only when a market has nothing else", async () => {
    const { hiddenLegs, DEFAULT_LADDER_PARLAY } = await import("@/components/ParlayBoard");
    const shown = [leg("njoku", "rec", "u2.5", 0.1)];
    const found = [...shown, leg("njoku", "rec", "o2.5"), leg("njoku", "rush_att", "o0.5"), leg("njoku", "rush_att", "o4.5", -0.1, 0.02), leg("njoku", "anytime_td", "Anytime TD", -0.1, 0.05)];
    expect(ids(hiddenLegs(found, shown, ["draftkings"], DEFAULT_LADDER_PARLAY))).toEqual(["njoku o0.5", "njoku Anytime TD"]);
  });
});
