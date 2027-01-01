import { describe, expect, it } from "vitest";
import { atdStake } from "@/lib/atd";
import { mockProvider } from "@/lib/data/mock";
import { evaluateAll } from "@/lib/evaluate";
import { atdBelowFloor, isTdFile, markPlays, playsOptions, playsPrefs, splitPlays } from "@/lib/playsPage";
import { collectPlays } from "@/lib/plays";
import { projectionChanges } from "@/lib/projectionChanges";
import { autoMap, buildRows, parseCsvText } from "@/lib/projections";
import { useApp } from "@/store/app";

describe("marks changed players who are on the Plays page", () => {
  it.each(["NBA", "NFL"] as const)("%s: matches the list the page shows, before and after", async (sport) => {
    const slate = await mockProvider.getSlate(sport), { props } = await mockProvider.getOdds(sport), app = useApp.getState();
    const f = parseCsvText(await mockProvider.sampleProjectionsCsv!(sport));
    const before = buildRows(f, autoMap(f.columns, sport), sport, Object.values(slate.players), slate.teams, {});
    // every third player moves a lot, up or down
    const after = before.map((r, i) => (i % 3 ? r : { ...r, values: Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, v * (i % 2 ? 1.5 : 0.6)])) }));
    const c = markPlays(projectionChanges(sport, { rows: before, createdAt: "x" }, after, slate, 0), before, after, slate, props, app);
    // the whole board, as the page works it out
    const page = (rows: typeof before) => {
      const s = app.settings, projections = Object.fromEntries(rows.filter((r) => r.playerId).map((r) => [r.playerId!, r]));
      const evals = evaluateAll(slate, props, { projections, overrides: {}, sim: s.sim, fairSource: s.fairSource, projWeight: s.projWeight, sharpBooks: s.sharpBooks, forcedSide: "auto", kellyFraction: s.kellyFraction }).filter((e) => e.game.status === "pregame");
      const o = playsOptions(playsPrefs(app, sport));
      return new Set([...collectPlays(evals, o.main), ...collectPlays(evals, o.alt!)].map((p) => p.e.player.id));
    };
    const was = page(before), is = page(after), players = c.games.flatMap((g) => g.players);
    expect(players.length).toBeGreaterThan(5);
    for (const p of players) expect([p.name, p.plays]).toEqual([p.name, was.has(p.playerId!) ? (is.has(p.playerId!) ? "on" : "off") : is.has(p.playerId!) ? "new" : undefined]);
    expect(players.some((p) => p.plays)).toBe(true);
    for (const g of c.games) expect(g.players.map((p) => !!p.plays)).toEqual(g.players.map((p) => !!p.plays).sort((x, y) => Number(y) - Number(x))); // listed first
    // the Min Edge box decides: nobody clears a floor this high (Anytime TD and defense have their own)
    const high = markPlays(c, before, after, slate, props, { ...app, edgePrefs: { ...app.edgePrefs, threshold: 100000, atdThreshold: 100000, defThreshold: 100000 } });
    expect(high.games.flatMap((g) => g.players).some((p) => p.plays)).toBe(false);
  });
});

describe("negative edges for a touchdown file", () => {
  const load = async (sport: "NFL" | "NBA") => {
    const slate = await mockProvider.getSlate(sport), { props } = await mockProvider.getOdds(sport), app = useApp.getState(), s = app.settings;
    const f = parseCsvText(await mockProvider.sampleProjectionsCsv!(sport));
    const rows = buildRows(f, autoMap(f.columns, sport), sport, Object.values(slate.players), slate.teams, {});
    const projections = Object.fromEntries(rows.filter((r) => r.playerId).map((r) => [r.playerId!, r]));
    const evals = evaluateAll(slate, props, { projections, overrides: {}, sim: s.sim, fairSource: s.fairSource, projWeight: s.projWeight, sharpBooks: s.sharpBooks, forcedSide: "auto", kellyFraction: s.kellyFraction });
    return { evals, main: playsOptions(playsPrefs(app, sport)).main };
  };
  it("adds only Anytime TD Yes under the minimum, and no one already listed", async () => {
    const { evals, main } = await load("NFL");
    const neg = atdBelowFloor(evals, main), plays = collectPlays(evals, main);
    expect(neg.some((pl) => pl.edge < 0)).toBe(true);
    for (const pl of neg) expect([pl.e.market.key, pl.side, pl.edge < main.atdFloor!]).toEqual(["anytime_td", "over", true]);
    const on = new Set(plays.filter((pl) => pl.e.market.key === "anytime_td").map((pl) => pl.e.player.id));
    expect(neg.some((pl) => on.has(pl.e.player.id))).toBe(false);
    expect(plays.every((pl) => pl.e.market.key !== "anytime_td" || pl.edge >= main.atdFloor!)).toBe(true); // the plays themselves don't change
  });
  it("stakes a negative edge from the first column of the Anytime TD table", () => {
    expect([[600, -0.035], [335, -0.072], [770, -0.094], [650, -0.175], [200, -0.01], [900, -0.3]].map(([o, e]) => atdStake(o, e))).toEqual([10, 10, 10, 10, 25, 7.5]);
  });
  it("adds nothing for NBA", async () => {
    const { evals, main } = await load("NBA");
    expect(atdBelowFloor(evals, main)).toEqual([]);
  });
});

describe("Group By", () => {
  it.each(["game", "book", "time"] as const)("%s: every play lands in one section, in the same order", async (by) => {
    const slate = await mockProvider.getSlate("NFL"), { props } = await mockProvider.getOdds("NFL"), app = useApp.getState(), s = app.settings;
    const f = parseCsvText(await mockProvider.sampleProjectionsCsv!("NFL"));
    const rows = buildRows(f, autoMap(f.columns, "NFL"), "NFL", Object.values(slate.players), slate.teams, {});
    const projections = Object.fromEntries(rows.filter((r) => r.playerId).map((r) => [r.playerId!, r]));
    const evals = evaluateAll(slate, props, { projections, overrides: {}, sim: s.sim, fairSource: s.fairSource, projWeight: s.projWeight, sharpBooks: s.sharpBooks, forcedSide: "auto", kellyFraction: s.kellyFraction });
    const plays = collectPlays(evals, playsOptions(playsPrefs(app, "NFL")).main), sections = splitPlays(plays, by);
    const of = (pl: (typeof plays)[number]) => (by === "game" ? pl.e.game.id : by === "book" ? pl.books[0].book : pl.e.game.start);
    expect(sections.length).toBe(new Set(plays.map(of)).size);
    expect(sections.length).toBeGreaterThan(1);
    for (const x of sections) expect(x.plays).toEqual(plays.filter((pl) => of(pl) === of(x.plays[0])));
    expect(sections.reduce((n, x) => n + x.plays.length, 0)).toBe(plays.length);
    const rank = sections.map((x) => (by === "book" ? -x.plays.length : Date.parse(x.plays[0].e.game.start)));
    expect(rank).toEqual([...rank].sort((a, b) => a - b));
  });
});

describe("spotting Chris Wecht's touchdown file", () => {
  const file = (name: string, ...values: Record<string, number>[]) => ({ name, rows: values.map((v, i) => ({ playerId: null, name: `P${i}`, team: "", values: v, sds: {} })) });
  it("knows it by name, or because it only has touchdowns", () => {
    expect(isTdFile(file("christ wecht week 18", { rush_td: 0.3, rec_yds: 40 }))).toBe(true);
    expect(isTdFile(file("projections-nfl_unabated_ATD", { rush_td: 0.29, rec_td: 0 }, { rush_td: 0.14, rec_td: 0 }))).toBe(true);
  });
  it("leaves every other file alone", () => {
    expect(isTdFile(file("projections_betting", { rush_td: 0.3 }, { rec_yds: 40, rec_td: 0.2 }))).toBe(false);
    expect(isTdFile(file("empty"))).toBe(false);
    expect(isTdFile(undefined)).toBe(false);
  });
});
