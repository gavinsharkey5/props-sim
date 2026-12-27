import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeCareer } from "@/lib/career";
import { espnCareerVs } from "@/lib/data/espn";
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
