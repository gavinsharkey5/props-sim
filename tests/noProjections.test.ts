import { afterEach, describe, expect, it, vi } from "vitest";
import { MARKET_BY_KEY } from "@/lib/markets";
import { hitIn, hitLabel, isTrend, rankRate, recentHit, withoutEdgeFilters } from "@/lib/recent";
import { estOrder } from "@/components/ParlayBuilder";
import { DEFAULT_FILTERS } from "@/store/app";
import { last10Csv } from "@/lib/data/last10";
import { mockProvider } from "@/lib/data/mock";
import { autoMap, buildRows, parseCsvText } from "@/lib/projections";
import { defaultProjections, isOwnSet } from "@/lib/defaults";
import { canRefresh, isOwner, seesDefaultEdges } from "@/lib/auth";
import { resolveSet } from "@/lib/projections";
import type { ProjectionSet } from "@/store/app";
import type { Leg } from "@/components/ParlayBoard";
import type { EvalProp } from "@/lib/evaluate";

const ev = (key: string, vals: number[], o: Record<string, unknown> = {}) =>
  ({ prop: { alt: false }, market: MARKET_BY_KEY[key], last10: vals.map((v) => ({ v, hit: false })), line: 50.5, side: "over", best: { over: { book: "fanduel", odds: -110 } }, game: { status: "pregame", sport: "NFL" }, ...o }) as unknown as EvalProp;

describe("without projections", () => {
  it("counts recent hits against the line and side asked for", () => {
    const e = ev("rush_yds", [40, 50, 60, 70, 80]);
    expect(recentHit(e, 50.5, "over")).toMatchObject({ hits: 3, n: 5 });
    expect(recentHit(e, 65.5, "over").hits).toBe(2);
    expect(recentHit(e, 50.5, "under").hits).toBe(2);
    expect(recentHit(ev("anytime_td", [0, 1, 2]), 0, "over").hits).toBe(2);
    expect(hitLabel(recentHit(ev("first_td", [0, 0, 0]), 0.5, "under"))).toBe("—"); // no history, not 3/3
  });
  it("counts the last 20 and games against the opponent the same way", () => {
    expect(hitIn([40, 60, 70], MARKET_BY_KEY.rush_yds, 50.5, "over")).toMatchObject({ hits: 2, n: 3 });
    expect(hitIn([40, 60, 70], MARKET_BY_KEY.rush_yds, 50.5, "under").hits).toBe(1);
    expect(hitLabel(hitIn([], MARKET_BY_KEY.rush_yds, 50.5, "over"))).toBe("—"); // never faced them
  });
  it("needs five games before a rate ranks", () => {
    expect(rankRate({ n: 1, rate: 1 })).toBeNull();
    expect(rankRate({ n: 5, rate: 0.8 })).toBe(0.8);
  });
  it("trends are pregame main lines that keep hitting at a fair price", () => {
    const good = [60, 60, 60, 40, 60];
    expect(isTrend(ev("rush_yds", good))).toBe(true);
    expect(isTrend(ev("rush_yds", [60, 40, 40, 40, 60]))).toBe(false);
    expect(isTrend(ev("rush_yds", good, { best: { over: { book: "fanduel", odds: -450 } } }))).toBe(false);
    expect(isTrend(ev("rush_yds", good, { game: { status: "live", sport: "NFL" } }))).toBe(false);
    expect(isTrend(ev("rush_yds", good, { prop: { alt: true } }))).toBe(false);
    expect(isTrend(ev("anytime_td", [0, 0, 0, 0, 0], { side: "under", best: { under: { book: "fanduel", odds: -120 } } }))).toBe(false);
  });
  it("suggests the main-line over first in the builder", () => {
    const e = ev("rush_yds", [60, 60, 60, 60, 60]);
    const leg = (label: string, isMain: boolean) => ({ e, label, line: +label.slice(1), side: label[0] === "u" ? "under" : "over", isMain }) as unknown as Leg;
    expect([leg("o30.5", false), leg("u50.5", true), leg("o50.5", true)].sort(estOrder).map((l) => l.label)).toEqual(["o50.5", "u50.5", "o30.5"]);
  });
  it("ignores filters that need an edge or a projection", () => {
    expect(withoutEdgeFilters({ ...DEFAULT_FILTERS, minEdge: "5", onlyProjected: true, team: "x" })).toMatchObject({ minEdge: "", onlyProjected: false, team: "x" });
  });
  it.each(["NFL", "NBA", "CFB"] as const)("%s: Use Last 10 Avg gives every player with games a projection", async (sport) => {
    const slate = await mockProvider.getSlate(sport);
    const csv = parseCsvText(last10Csv(slate));
    const rows = buildRows(csv, autoMap(csv.columns, sport), sport, Object.values(slate.players), slate.teams, {});
    const withGames = Object.values(slate.players).filter((p) => slate.logs[p.id]?.length);
    const got = new Map(rows.map((r) => [r.playerId, r]));
    expect(withGames.length).toBeGreaterThan(20);
    for (const p of withGames) expect(Object.keys(got.get(p.id)?.values ?? {}).length, p.name).toBeGreaterThan(0);
    const [p] = withGames, key = sport === "NBA" ? "pts" : "rec_yds", l10 = slate.logs[p.id].slice(-10);
    if (l10.every((g) => g.stats[key] != null)) expect(got.get(p.id)!.values[key]).toBeCloseTo(l10.reduce((a, g) => a + g.stats[key], 0) / l10.length, 1);
  });
});

describe("default mode", () => {
  afterEach(() => vi.unstubAllEnvs());
  it.each(["NFL", "NBA", "CFB"] as const)("%s: the default equals uploading the last-10 file", async (sport) => {
    const slate = await mockProvider.getSlate(sport);
    const csv = parseCsvText(last10Csv(slate));
    const rows = buildRows(csv, autoMap(csv.columns, sport), sport, Object.values(slate.players), slate.teams, {});
    const file = resolveSet("a", [{ id: "a", rows } as unknown as ProjectionSet]);
    const def = defaultProjections(slate, sport);
    expect(Object.keys(def).length).toBeGreaterThan(20);
    for (const id of Object.keys(def)) expect(def[id].values, id).toEqual(file[id]?.values);
  });
  it("only uploaded files count as someone's own projections", () => {
    const sets = [{ id: "s", sample: true }, { id: "u" }, { id: "bs", blend: [{ setId: "s", weight: 1 }] }, { id: "bu", blend: [{ setId: "s", weight: 1 }, { setId: "u", weight: 1 }] }] as unknown as ProjectionSet[];
    expect(["s", "u", "bs", "bu", "gone", null].map((id) => isOwnSet(id, sets))).toEqual([false, true, false, true, false, false]);
  });
  it("shows default edges only to the listed users", () => {
    vi.stubEnv("AUTH_USERS", "a@x.com:1,b@x.com:2");
    vi.stubEnv("EDGE_USERS", " A@x.com , c@x.com");
    expect(["a@x.com", "b@x.com", null].map(seesDefaultEdges)).toEqual([true, false, false]);
    vi.stubEnv("EDGE_USERS", "");
    expect(seesDefaultEdges("a@x.com")).toBe(false);
  });
  it("only the listed users can refresh odds, apart from who sees edges", () => {
    vi.stubEnv("AUTH_USERS", "a@x.com:1,b@x.com:2");
    vi.stubEnv("EDGE_USERS", "a@x.com,b@x.com");
    vi.stubEnv("REFRESH_USERS", "A@x.com");
    expect(["a@x.com", "b@x.com", null].map(canRefresh)).toEqual([true, false, false]);
    vi.stubEnv("REFRESH_USERS", "");
    expect(canRefresh("a@x.com")).toBe(false);
  });

  it("shows the owner's extras only to the emails in OWNER_USERS", () => {
    vi.stubEnv("AUTH_USERS", "a@x.com:1,b@x.com:2");
    vi.stubEnv("REFRESH_USERS", "a@x.com,b@x.com");
    vi.stubEnv("OWNER_USERS", "A@x.com");
    expect(["a@x.com", "b@x.com", null].map(isOwner)).toEqual([true, false, false]);
    vi.stubEnv("OWNER_USERS", "");
    expect(isOwner("a@x.com")).toBe(false);
  });
});
