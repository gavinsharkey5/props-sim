import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
const { useApp } = await import("@/store/app");
const { mockProvider } = await import("@/lib/data/mock");
const { evaluateAll } = await import("@/lib/evaluate");
const { autoMap, buildRows, parseCsvText } = await import("@/lib/projections");
const { playsOptions, playsPrefs } = await import("@/lib/playsPage");
const { collectPlays } = await import("@/lib/plays");
const { groupOf } = await import("@/lib/markets");

describe("defense markets have their own minimum edge", () => {
  const migrate = useApp.persist.getOptions().migrate!;
  it("starts at 25%, and 20% on defense", () => expect(useApp.getState().edgePrefs).toMatchObject({ threshold: 25, defThreshold: 20 }));
  it("moves the old 22.5% default to 25% but leaves a picked number alone", async () => {
    expect(await migrate({ edgePrefs: { threshold: 22.5, minLiquidity: 10, atdThreshold: 0.5 } }, 14)).toMatchObject({ edgePrefs: { threshold: 25 } });
    expect(await migrate({ edgePrefs: { threshold: 15, minLiquidity: 10, atdThreshold: 0.5 } }, 14)).toMatchObject({ edgePrefs: { threshold: 15 } });
  });
  it("Plays: each number moves only its own markets, main and alt lines", async () => {
    const slate = await mockProvider.getSlate("NBA"), { props } = await mockProvider.getOdds("NBA"), app = useApp.getState(), s = app.settings;
    const f = parseCsvText(await mockProvider.sampleProjectionsCsv!("NBA"));
    const rows = buildRows(f, autoMap(f.columns, "NBA"), "NBA", Object.values(slate.players), slate.teams, {});
    const projections = Object.fromEntries(rows.filter((r) => r.playerId).map((r) => [r.playerId!, r]));
    const evals = evaluateAll(slate, props, { projections, overrides: {}, sim: s.sim, fairSource: s.fairSource, projWeight: s.projWeight, sharpBooks: s.sharpBooks, forcedSide: "auto", kellyFraction: s.kellyFraction });
    const list = (threshold: number, defThreshold: number) => {
      const o = playsOptions(playsPrefs({ ...app, edgePrefs: { ...app.edgePrefs, threshold, defThreshold } }, "NBA"));
      const all = [...collectPlays(evals, o.main), ...collectPlays(evals, o.alt!)];
      const isDef = (p: (typeof all)[number]) => groupOf(p.e.market.key) === "defense";
      return { def: all.filter(isDef), rest: all.filter((p) => !isDef(p)) };
    };
    const a = list(25, 20), b = list(25, 25), c = list(1000, 20);
    expect(a.def.length).toBeGreaterThan(b.def.length);
    expect(a.def.every((p) => p.edge >= 0.2)).toBe(true);
    expect(a.rest.length).toBeGreaterThan(0);
    expect(a.rest.every((p) => p.edge >= 0.25)).toBe(true);
    expect(a.rest).toEqual(b.rest);
    expect(c.rest).toEqual([]);
    expect(c.def).toEqual(a.def);
  });
});
