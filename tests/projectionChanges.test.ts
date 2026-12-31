import { describe, expect, it } from "vitest";
import { previousUpload, projectionChanges, setBefore } from "@/lib/projectionChanges";
import type { ProjectionRow } from "@/store/app";
import type { Game, Sport, Team } from "@/lib/types";

const NOW = Date.parse("2026-12-29T23:00:00Z");
const row = (name: string, team: string, values: Record<string, number>, minutes?: number) => ({ playerId: null, name, team, values, sds: {}, minutes }) as ProjectionRow;
const teams = Object.fromEntries(["PHI", "BOS", "NYK", "MIA"].map((a) => [a.toLowerCase(), { id: a.toLowerCase(), abbr: a }])) as unknown as Record<string, Team>;
const game = (id: string, awayId: string, homeId: string, start: string, status = "pregame") => ({ id, awayId, homeId, start, status }) as Game;
const slate = { teams, games: [game("late", "nyk", "mia", "2026-12-30T02:00:00Z"), game("early", "phi", "bos", "2026-12-30T00:00:00Z"), game("tomorrow", "phi", "mia", "2026-12-31T00:00:00Z")] };
const run = (a: ProjectionRow[], b: ProjectionRow[], s = slate, sport: Sport = "NBA") => projectionChanges(sport, { rows: a, createdAt: "x" }, b, s, NOW).games;

describe("what changed since the last projections file", () => {
  it("lists changes by game, soonest first, biggest move first", () => {
    const g = run(
      [row("Maxey", "PHI", { pts: 25.4 }), row("Bona", "PHI", { pts: 6.1, reb: 6.1 }), row("Brunson", "NY", { pts: 27 })],
      [row("Maxey", "PHI", { pts: 24 }), row("Bona", "PHI", { pts: 3.3, reb: 3.4 }), row("Brunson", "NYK", { pts: 29 })]);
    expect(g.map((x) => x.gameId)).toEqual(["early", "late"]);
    expect(g[0].players.map((p) => p.name)).toEqual(["Bona", "Maxey"]);
    expect(g[0].players[0].stats).toEqual([{ key: "reb", label: "REB", from: 6.1, to: 3.4 }, { key: "pts", label: "PTS", from: 6.1, to: 3.3 }]);
  });
  it("ignores small nudges", () => expect(run([row("A", "PHI", { pts: 20 })], [row("A", "PHI", { pts: 20.9 })])).toEqual([]));
  it("says who was added or removed, unless he barely plays", () => {
    const g = run([row("Out", "PHI", { pts: 15 }), row("Bench", "PHI", { pts: 2 }), row("A", "PHI", { pts: 9 })], [row("In", "PHI", { pts: 22.9 }), row("A", "PHI", { pts: 9 })]);
    expect(g[0].players.map((p) => [p.name, p.kind])).toEqual([["In", "in"], ["Out", "out"]]);
  });
  it("says once when a whole team is left out or back", () => {
    const a = [row("A", "PHI", { pts: 20 }), row("B", "BOS", { pts: 20 })];
    expect(run(a, [a[0]])[0]).toMatchObject({ teamsOut: ["BOS"], players: [] });
    expect(run([a[0]], a)[0]).toMatchObject({ teamsIn: ["BOS"], players: [] });
  });
  it("skips games that have started, without moving them to the team's next game", () => {
    const a = [row("A", "PHI", { pts: 20 })], b = [row("A", "PHI", { pts: 10 })];
    for (const s of [game("early", "phi", "bos", "2026-12-29T22:00:00Z"), game("early", "phi", "bos", "2026-12-29T22:00:00Z", "live")]) expect(run(a, b, { teams, games: [s, slate.games[2]] })).toEqual([]);
  });
  it("looks back at an earlier upload as things stood then", () => {
    const a = [row("A", "PHI", { pts: 20 })], b = [row("A", "PHI", { pts: 10 })];
    const back = (at: string, status: string) => projectionChanges("NBA", { rows: a, createdAt: "x" }, b, { teams, games: [game("early", "phi", "bos", "2026-12-29T22:00:00Z", status), slate.games[2]] }, Date.parse(at), true).games.map((g) => g.gameId);
    for (const status of ["pregame", "live", "final"]) {
      expect(back("2026-12-29T21:30:00Z", status)).toEqual(["early"]);
      expect(back("2026-12-29T22:30:00Z", status)).toEqual([]);
    }
  });
  it("finds the file before one, skipping blends", () => {
    const s = [["a", "17"], ["b", "18"], ["mix", "19"], ["c", "20"]].map(([id, h]) => ({ id, sport: "NBA" as Sport, createdAt: `2026-12-29T${h}`, blend: id === "mix" ? [] : undefined }));
    expect(setBefore(s, s[3], (x) => x.slice(0, 10))?.id).toBe("b");
    expect(setBefore(s, s[0], (x) => x.slice(0, 10))).toBeUndefined();
  });
  it("doesn't call a missing minutes column a change", () => expect(run([row("A", "PHI", { pts: 20 }, 34)], [row("A", "PHI", { pts: 20 })])).toEqual([]));
  it("shows touchdowns to two places, so rounding can't make a change", () => {
    const td = (x: number, y: number) => run([row("A", "PHI", { rush_td: x })], [row("A", "PHI", { rush_td: y })], slate, "NFL");
    expect(td(0.14, 0.16)).toEqual([]);
    expect(td(0.55, 0.72)[0].players[0].stats[0]).toMatchObject({ from: 0.55, to: 0.72 });
  });
  it("compares with the day's latest earlier file only", () => {
    const l = [["NBA", "2026-12-28T20"], ["NBA", "2026-12-29T17"], ["NBA", "2026-12-29T18"], ["NFL", "2026-12-29T19"], ["NBA", "2026-12-29T21"]].map(([sport, at]) => ({ sport: sport as Sport, at }));
    const day = (s: string) => s.slice(0, 10);
    expect(previousUpload(l, "NBA", "2026-12-29T20", day)?.at).toBe("2026-12-29T18");
    expect(previousUpload(l, "NBA", "2026-12-29T17", day)).toBeUndefined();
  });
});
