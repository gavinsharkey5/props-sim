import { afterEach, describe, expect, it, vi } from "vitest";
import { espnGameLog } from "@/lib/data/espn";
import { addSnaps, parseSnaps } from "@/lib/data/snaps";
import { evaluateAll } from "@/lib/evaluate";
import { generateSlate } from "@/lib/mock/generate";
import { DEFAULT_SIM_SETTINGS } from "@/lib/sim";
import type { Sport } from "@/lib/types";

afterEach(() => vi.unstubAllGlobals());

describe("game log", () => {
  it("dates a night game by US Eastern time and leaves snaps blank", async () => {
    const body = {
      names: ["rushingYards"], events: { 1: { gameDate: "2026-11-20T01:15:00.000+00:00", atVs: "@", opponent: { id: "34" } } },
      seasonTypes: [{ displayName: "2026 Regular Season", categories: [{ events: [{ eventId: "1", stats: ["21"] }] }] }],
    };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body)));
    const [g] = await espnGameLog("NFL", "4242335", () => "NFL-HOU");
    expect(g).toMatchObject({ date: "2026-11-19", home: false, stats: { rush_yds: 21 } });
    expect(g.minutes).toBeUndefined();
  });
});

describe("snap counts", () => {
  const row = (pfr_player_id: string, position: string, offense_snaps: string) => ({ pfr_game_id: "202611190htx", pfr_player_id, position, offense_snaps });
  const snaps = parseSnaps([row("TaylJo02", "RB", "34"), row("Kick00", "K", "0"), row("NoId00", "WR", "20")], { TaylJo02: "4242335", Kick00: "9" });
  it("maps players to ESPN ids and leaves out kickers and unknown players", () => {
    expect(snaps).toEqual({ 4242335: { "2026-11-19": 34 } });
  });
  it("fills matching games and leaves the rest blank, not 0", () => {
    const g = (date: string) => ({ date, season: 2026, oppId: "NFL-HOU", home: false, stats: {} });
    const out = addSnaps({ "NFL-4242335": [g("2026-11-15"), g("2026-11-19")], "NFL-1": [g("2026-11-19")] }, snaps);
    expect(out["NFL-4242335"].map((x) => x.minutes)).toEqual([undefined, 34]);
    expect(out["NFL-1"][0].minutes).toBeUndefined();
  });
});

describe("a player with no position", () => {
  it.each([["NBA", "SF"], ["NFL", "WR"]] as [Sport, string][])("%s: priced like a %s, but gets no defense rank", (sport, pos) => {
    const { slate, trueMeans } = generateSlate(sport, new Date("2026-12-26T18:00:00Z"));
    const id = Object.values(slate.players).find((p) => p.pos === pos && slate.props.some((x) => x.playerId === p.id))!.id;
    const props = slate.props.filter((p) => p.playerId === id);
    const run = (as: string) => evaluateAll({ ...slate, players: { ...slate.players, [id]: { ...slate.players[id], pos: as } } }, props, {
      projections: { [id]: { values: trueMeans[id], sds: {} } }, overrides: {}, sim: DEFAULT_SIM_SETTINGS, fairSource: "proj", projWeight: 1, sharpBooks: [], kellyFraction: 0.25,
    });
    const known = run(pos), blank = run("");
    expect(blank.map((e) => [e.fair, e.bestEdge, e.projection])).toEqual(known.map((e) => [e.fair, e.bestEdge, e.projection]));
    expect(blank.every((e) => e.dvpRank === null)).toBe(true);
  });
});
