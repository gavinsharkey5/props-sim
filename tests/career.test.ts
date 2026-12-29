import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeCareer } from "@/lib/career";
import { espnCareerVs, espnPlayerLog } from "@/lib/data/espn";
import type { GameLog } from "@/lib/types";

afterEach(() => vi.unstubAllGlobals());

const TEAMS = { sports: [{ leagues: [{ teams: [{ id: "17", abbreviation: "NE" }, { id: "2", abbreviation: "BUF" }].map((t) => ({ team: { ...t, displayName: t.abbreviation, shortDisplayName: t.abbreviation } })) }] }] };
/** One game against NE and one against BUF each season. */
const season = (y: string) => ({
  filters: [{ name: "league", options: [{ value: "nfl" }] }, { name: "season", value: "2026", options: ["2026", "2025", "2024"].map((value) => ({ value })) }],
  names: ["receivingYards"],
  events: { 1: { gameDate: `${y}-10-18T17:00:00Z`, atVs: "@", opponent: { id: "17" } }, 2: { gameDate: `${y}-11-01T17:00:00Z`, atVs: "vs", opponent: { id: "2" } } },
  seasonTypes: [{ displayName: `${y} Regular Season`, categories: [{ events: [{ eventId: "1", stats: ["44"] }, { eventId: "2", stats: ["90"] }] }] }],
});
const stub = (down: string[] = []) => vi.stubGlobal("fetch", async (url: string) => {
  if (url.includes("/teams?")) return new Response(JSON.stringify(TEAMS));
  const y = url.match(/season=(\d+)/)?.[1] ?? "2026";
  return down.includes(y) ? new Response("", { status: 500 }) : new Response(JSON.stringify(season(y)));
});

describe("career vs opponent", () => {
  it("collects only that opponent's games from every season", async () => {
    stub();
    const r = await espnCareerVs("NFL", "1", "NFL-NE");
    expect(r?.games.map((g) => [g.date, g.oppId])).toEqual(["2024", "2025", "2026"].map((y) => [`${y}-10-18`, "NFL-NE"]));
    expect(r?.missing).toEqual([]);
  });
  it("names a season that failed to load instead of hiding the gap", async () => {
    stub(["2024"]);
    expect((await espnCareerVs("NFL", "1", "NFL-NE"))?.missing).toEqual([2024]);
  });
  it("returns null when the player's history can't be loaded", async () => {
    stub(["2026"]);
    expect(await espnCareerVs("NFL", "1", "NFL-NE")).toBeNull();
  });
  it("returns an empty history for a player who hasn't played yet", async () => {
    vi.stubGlobal("fetch", async (url: string) => new Response(JSON.stringify(url.includes("/teams?") ? TEAMS : { filters: [{ name: "season", value: "0" }] })));
    expect(await espnCareerVs("NFL", "1", "NFL-NE")).toEqual({ games: [], missing: [] });
  });
  it("adds older games without duplicating or replacing recent ones", () => {
    const g = (date: string, minutes?: number): GameLog => ({ date, season: +date.slice(0, 4), oppId: "NFL-NE", home: true, minutes, stats: {} });
    const { logs, older } = mergeCareer([g("2026-10-18", 60)], [g("2024-10-18"), g("2026-10-18")]);
    expect(logs.map((x) => [x.date, x.minutes, older.has(x)])).toEqual([["2024-10-18", undefined, true], ["2026-10-18", 60, false]]);
  });
});

describe("game log without a slate", () => {
  const withInfo = (down: string[] = []) => {
    stub(down);
    const logs = globalThis.fetch as unknown as (url: string) => Promise<Response>;
    vi.stubGlobal("fetch", async (url: string) => (/athletes\/1$/.test(url) ? new Response(JSON.stringify({ athlete: { displayName: "Test Player", position: { abbreviation: "WR" }, team: { id: "2" } } })) : logs(url)));
  };
  it("joins this season and last, with his team and every opponent", async () => {
    withInfo();
    const r = await espnPlayerLog("NFL", "1", 2025);
    expect(r?.player).toMatchObject({ id: "NFL-1", name: "Test Player", teamId: "NFL-BUF", pos: "WR" });
    expect(r?.logs.map((g) => g.date)).toEqual(["2025-10-18", "2025-11-01", "2026-10-18", "2026-11-01"]);
    expect(Object.keys(r!.teams).sort()).toEqual(["NFL-BUF", "NFL-NE"]);
    expect(r?.missing).toBe(false);
  });
  it("says so when a season didn't load", async () => {
    withInfo(["2025"]);
    expect(await espnPlayerLog("NFL", "1", 2025)).toMatchObject({ missing: true });
  });
  it("returns null when nothing loaded", async () => {
    withInfo(["2025", "2026"]);
    expect(await espnPlayerLog("NFL", "1", 2025)).toBeNull();
  });
});
