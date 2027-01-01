import { describe, expect, it } from "vitest";
import { bestOver, byFantasyPoints, comparablePlayers, compareFantasy, compareGroups, comparePlayers, compareType, fantasyPoints, fantasyType, higher, mainProps, readSides, searchPlayers } from "@/lib/compare";
import type { Player, Prop, Team } from "@/lib/types";

const pl = (id: string, pos: string): Player => ({ id, sport: "NFL", name: id, teamId: "t", pos });
const prop = (playerId: string, market: string, line: number, books: [string, number, number | null][], alt = false): Prop =>
  ({ id: `${playerId}:${market}:${line}`, playerId, gameId: "g", market, line, alt, books: books.map(([book, l, over]) => ({ book, line: l, over, under: null })) });

describe("compare", () => {
  it("finds players however a phone types the name, and by team", () => {
    const named = (name: string, teamId: string): Player => ({ ...pl(name, "WR"), name, teamId });
    const players = [named("A.J. Brown", "phi"), named("Ja'Marr Chase", "cin"), named("Amon-Ra St. Brown", "det"), named("Jerry Jeudy", "cle")];
    const teams = Object.fromEntries([["phi", "Philadelphia Eagles"], ["cin", "Cincinnati Bengals"], ["det", "Detroit Lions"], ["cle", "Cleveland Browns"]]
      .map(([id, name]) => [id, { id, sport: "NFL", abbr: id.toUpperCase(), name, color: "#000" } as Team]));
    const find = (q: string) => searchPlayers(players, teams, q).map((p) => p.name);
    expect(find("aj brown ")).toEqual(["A.J. Brown"]);
    expect(find("Ja\u2019marr")).toEqual(["Ja'Marr Chase"]);
    expect(find("amon ra")).toEqual(["Amon-Ra St. Brown"]);
    expect(find("brown")).toEqual(["A.J. Brown", "Amon-Ra St. Brown"]); // not every Cleveland player
    expect(find("browns")).toEqual(["Jerry Jeudy"]);
    expect(find("cin")).toEqual(["Ja'Marr Chase"]);
    expect(find(" ")).toHaveLength(4);
    expect(find("?")).toEqual([]);
  });
  it("groups positions: WR with TE, FB with RB, no kickers or unknowns", () => {
    expect(["QB", "RB", "FB", "WR", "TE", "K", ""].map((p) => compareType(pl("x", p)))).toEqual(["QB", "RB", "RB", "REC", "REC", null, null]);
  });
  it("rates the bigger line higher, then the likelier over on the same line", () => {
    expect(higher({ line: 5.5, over: 150 }, { line: 4.5, over: -200 })).toBe("a");
    expect(higher({ line: 5.5, over: 105 }, { line: 5.5, over: -140 })).toBe("b");
    expect(higher({ line: 5.5, over: 100 }, { line: 5.5, over: -100 })).toBeNull();
    expect(higher({ line: 5.5, over: 100 }, null)).toBeNull();
  });
  it("prices both players at the same book when it can", () => {
    // FanDuel only has A at the main line; DraftKings has both
    const main = mainProps([
      prop("a", "rec", 5.5, [["fanduel", 5.5, -160], ["draftkings", 5.5, -120]]),
      prop("b", "rec", 5.5, [["fanduel", 4.5, -190], ["draftkings", 5.5, -130]]),
    ]);
    const rec = comparePlayers(main, "REC", "a", "b")[0];
    expect([rec.a, rec.b, rec.higher]).toEqual([{ line: 5.5, over: -120 }, { line: 5.5, over: -130 }, "b"]);
    expect(rec.books.map((r) => [r.book, r.higher])).toEqual([["fanduel", "a"], ["draftkings", "b"]]);
  });
  it("lists a book only one player has, and leaves a missing market blank", () => {
    const main = mainProps([prop("a", "rush_yds", 60.5, [["caesars", 60.5, -110]]), prop("a", "rush_yds", 80.5, [["fanduel", 80.5, 200]], true)]);
    const rows = comparePlayers(main, "RB", "a", "b");
    expect(rows.map((r) => r.market.key)).toEqual(["rush_att", "rush_yds", "anytime_td"]);
    expect(rows[1].books).toEqual([{ book: "caesars", a: { line: 60.5, over: -110 }, b: null, higher: null }]);
    expect(rows[1].higher).toBeNull();
    expect(rows[0].a).toBeNull();
  });
  it("finds the best over price at the main line only", () => {
    const main = mainProps([prop("a", "rec", 5.5, [["fanduel", 5.5, -120], ["betmgm", 5.5, 105], ["caesars", 5.5, 105], ["draftkings", 6.5, 160]])]);
    const rec = comparePlayers(main, "REC", "a", undefined)[0];
    expect(bestOver(rec, "a")).toEqual({ book: "betmgm", line: 5.5, over: 105 });
    expect(bestOver(rec, "b")).toBeNull();
  });
  it("hides a price far from every other book, and keeps the good ones next to it", () => {
    const shown = (p: Prop) => comparePlayers(mainProps([p]), p.market === "pass_cmp" ? "QB" : "REC", "a", undefined).find((r) => r.market.key === p.market)!.books.map((r) => r.book);
    // live prices, Dec 26 2026
    expect(shown(prop("a", "pass_cmp", 23.5, [["draftkings", 23.5, 101], ["betmgm", 23.5, 110], ["prophetx", 23.5, -9750], ["thescore", 22.5, -130]]))).toEqual(["draftkings", "betmgm", "thescore"]);
    expect(shown(prop("a", "anytime_td", 0.5, [["fanduel", 0.5, 750], ["novig", 0.5, -3233], ["prophetx", 0.5, 740]]))).toEqual(["fanduel", "prophetx"]);
    // sharp but believable, and only one other book: both stay
    expect(shown(prop("a", "rec", 5.5, [["draftkings", 5.5, -110], ["betmgm", 5.5, -115], ["prophetx", 5.5, -205]]))).toHaveLength(3);
    expect(shown(prop("a", "rec", 5.5, [["draftkings", 5.5, -110], ["prophetx", 5.5, -9750]]))).toHaveLength(2);
  });
  it("uses a book's line closest to the main line", () => {
    const main = mainProps([prop("a", "rec", 5.5, [["novig", 3.5, -300], ["novig", 5.5, -115]])]);
    expect(comparePlayers(main, "REC", "a", undefined)[0].books[0].a).toEqual({ line: 5.5, over: -115 });
  });
  it("offers only players with a line, biggest yardage first", () => {
    const players = Object.fromEntries([pl("lo", "WR"), pl("hi", "TE"), pl("none", "WR"), pl("k", "K")].map((p) => [p.id, p]));
    const main = mainProps([prop("lo", "rec_yds", 40.5, []), prop("hi", "rec_yds", 70.5, []), prop("k", "kick_pts", 7.5, [])]);
    expect(comparablePlayers(players, main).map((p) => p.id)).toEqual(["hi", "lo"]);
  });
});

describe("compare: fantasy mode", () => {
  const two = (playerId: string, market: string, line: number, over: number, under: number | null): Prop =>
    ({ id: `${playerId}:${market}`, playerId, gameId: "g", market, line, alt: false, books: [{ book: "fanduel", line, over, under }] });
  const rb = [two("rb", "rush_yds", 70.5, -110, -110), two("rb", "rec", 2.5, -110, -110), two("rb", "rec_yds", 15.5, -110, -110), two("rb", "anytime_td", 0.5, 100, null)];
  const wr = [two("wr", "rec", 6.5, -110, -110), two("wr", "rec_yds", 80.5, -110, -110), two("wr", "anytime_td", 0.5, 100, null)];

  it("keeps QBs to QBs and puts RB, WR and TE together", () => {
    expect(["QB", "RB", "FB", "WR", "TE", "K", "LB"].map((p) => fantasyType(pl("x", p)))).toEqual(["QB", "FLEX", "FLEX", "FLEX", "FLEX", null, null]);
  });
  it("scores full PPR across positions", () => {
    const f = compareFantasy(mainProps([...rb, ...wr]), pl("rb", "RB"), pl("wr", "WR"));
    const td = 6 * Math.LN2; // a 50% chance to score is 0.69 TDs on average
    expect(f.a!.points).toBeCloseTo(7.05 + 2.674 + 1.55 + td, 2);
    expect(f.b!.points).toBeCloseTo(6.67 + 8.05 + td, 2);
    expect([f.higher, f.a!.missing, f.b!.missing]).toEqual(["b", [], []]);
    expect(f.rows[0].points.b).toBeNull(); // no rushing line for the receiver
  });
  it("half PPR takes away half a point per catch and nothing else", () => {
    const main = mainProps([...rb, ...wr]);
    const full = compareFantasy(main, pl("rb", "RB"), pl("wr", "WR")), half = compareFantasy(main, pl("rb", "RB"), pl("wr", "WR"), "half");
    expect(full.a!.points - half.a!.points).toBeCloseTo(2.674 / 2, 2);
    expect(full.b!.points - half.b!.points).toBeCloseTo(6.67 / 2, 2);
    const others = (f: typeof full) => f.rows.filter((r) => r.market.key !== "rec").map((r) => r.points);
    expect(others(half)).toEqual(others(full));
  });
  it("the scoring can change who is higher and who is listed first", () => {
    // a runner without catches against a receiver with a lot of them
    const main = mainProps([two("run", "rush_yds", 125.5, -110, -110), two("run", "anytime_td", 0.5, 100, null), ...wr]);
    const run = pl("run", "RB"), rec = pl("wr", "WR");
    expect([compareFantasy(main, run, rec).higher, compareFantasy(main, run, rec, "half").higher]).toEqual(["b", "a"]);
    expect([byFantasyPoints([run, rec], main)[0].id, byFantasyPoints([run, rec], main, "half")[0].id]).toEqual(["wr", "run"]);
  });
  it("reads passing TDs from the price, without the book's cut", () => {
    expect(fantasyPoints("pass_td", { line: 1.5, over: -110, under: -110 })! / 4).toBeCloseTo(1.678, 2);
    expect(fantasyPoints("pass_td", { line: 1.5, over: -200, under: 160 })!).toBeGreaterThan(fantasyPoints("pass_td", { line: 1.5, over: 130, under: -160 })!);
  });
  it("values catches by price, and refunds a whole-number line", () => {
    const rec = (line: number, over: number, under: number) => fantasyPoints("rec", { line, over, under })!;
    expect(rec(4.5, -130, 100)).toBeGreaterThan(rec(4.5, 110, -140));
    expect(rec(4, -110, -110)).toBeGreaterThan(rec(3.5, -110, -110));
    expect(rec(4, -110, -110)).toBeLessThan(rec(4.5, -110, -110));
  });
  it("calls no winner when a needed line is missing", () => {
    const f = compareFantasy(mainProps([...rb, ...wr.slice(1)]), pl("rb", "RB"), pl("wr", "WR"));
    expect([f.higher, f.b!.missing]).toEqual([null, ["Recs"]]);
  });
  it("counts interceptions only when both QBs have the line, and fewer is better", () => {
    const qb = (id: string) => [two(id, "pass_yds", 250.5, -110, -110), two(id, "pass_td", 1.5, -110, -110)];
    const ints = [two("x", "pass_int", 0.5, 120, -150), two("y", "pass_int", 0.5, -150, 120)];
    const keys = (props: Prop[]) => compareFantasy(mainProps(props), pl("x", "QB"), pl("y", "QB"));
    expect(keys([...qb("x"), ...qb("y"), ints[0]]).rows.map((r) => r.market.key)).toEqual(["pass_yds", "pass_td"]);
    const f = keys([...qb("x"), ...qb("y"), ...ints]);
    expect([f.higher, f.rows[2].higher, f.rows[2].books[0].higher]).toEqual(["a", "a", "a"]);
  });
  it("lists the most points first, partial totals last", () => {
    const main = mainProps([...rb, ...wr, two("part", "rec_yds", 200.5, -110, -110)]);
    expect(byFantasyPoints([pl("part", "WR"), pl("rb", "RB"), pl("wr", "WR")], main).map((p) => p.id)).toEqual(["wr", "rb", "part"]);
  });
});

describe("compare: several players on a side", () => {
  const P = Object.fromEntries([["w1", "WR"], ["w2", "WR"], ["w3", "TE"], ["w4", "WR"], ["r1", "RB"]].map(([id, pos]) => [id, pl(id, pos)]));
  const pool = Object.values(P);
  const lines = (id: string, rec: number, yds: number, td: number) => [prop(id, "rec", rec, [["fanduel", rec, -110]]), prop(id, "rec_yds", yds, [["fanduel", yds, -110]]), prop(id, "anytime_td", 0.5, [["fanduel", 0.5, td]])];
  const all = [...lines("w1", 6.5, 80.5, 100), ...lines("w2", 3.5, 40.5, 300), ...lines("w3", 4.5, 50.5, 150), ...lines("w4", 5.5, 60.5, 150)];

  it("reads both sides from the address, and old one-player links still work", () => {
    const ids = (a: string | null, b: string | null, typeOf: typeof compareType | typeof fantasyType = compareType) => { const s = readSides(a, b, pool, typeOf); return [s.a.map((p) => p.id), s.b.map((p) => p.id), s.left]; };
    expect(ids("w1", "w2")).toEqual([["w1"], ["w2"], 0]);
    expect(ids("w1,w2,gone,w1", "w2,w3")).toEqual([["w1", "w2"], ["w3"], 0]); // nobody twice
    expect(ids("w1,r1", "w3")).toEqual([["w1"], ["w3"], 1]);
    expect(ids("w1,r1", "w3", fantasyType)).toEqual([["w1", "r1"], ["w3"], 0]);
    expect(ids(null, "w1")).toEqual([[], ["w1"], 0]);
  });
  it("adds up lines, and expected touchdowns for yes/no odds", () => {
    const g = compareGroups(mainProps(all), [P.w1, P.w2], [P.w3, P.w4]);
    expect(g.rows.map((r) => [r.market.key, r.higher])).toEqual([["rec", null], ["rec_yds", "a"], ["anytime_td", "b"]]);
    expect([g.rows[0].a.total, g.rows[0].b.total, g.rows[1].a.total, g.rows[1].b.total]).toEqual([10, 10, 121, 111]);
    expect(g.rows[2].a.total).toBeCloseTo(-Math.log(0.5) - Math.log(0.75), 3);
    expect(g.totals).toBeNull();
  });
  it("calls no winner with uneven sides or a missing line", () => {
    const winners = (props: Prop[], a: Player[], b: Player[], scoring?: "full") => { const g = compareGroups(mainProps(props), a, b, scoring); return [g.higher, ...g.rows.map((r) => r.higher)]; };
    expect(winners(all, [P.w1, P.w2], [P.w3])).toEqual([null, null, null, null]);
    expect(winners(all, [P.w1, P.w2], [P.w3], "full")).toEqual([null, null, null, null]);
    const g = compareGroups(mainProps(all.slice(1)), [P.w1, P.w2], [P.w3, P.w4], "full");
    expect([g.higher, g.rows.find((r) => r.market.key === "rec")!.a.partial, g.totals!.a.missing]).toEqual([null, true, ["w1 Recs"]]);
  });
  it("fantasy totals are the one-against-one totals added up", () => {
    const main = mainProps(all), one = (p: Player) => compareFantasy(main, p, undefined, "half").a!.points;
    const g = compareGroups(main, [P.w1, P.w2], [P.w3, P.w4], "half");
    expect(g.totals!.a.points).toBeCloseTo(one(P.w1) + one(P.w2), 6);
    expect(g.totals!.b.points).toBeCloseTo(one(P.w3) + one(P.w4), 6);
  });
});
