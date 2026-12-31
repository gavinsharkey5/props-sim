import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isoStamp } from "@/lib/data/snaps";
import { cellFor, parseSchedule, parseSnapRows, sideOf, snapGroup, snapsCsv, teamSnaps, teamView, trueShare, weekState, type SnapSeason } from "@/lib/snapCounts";

type Over = Partial<Record<string, string | number>>;
const line = (o: Over): Record<string, string> => Object.fromEntries(Object.entries({
  game_id: `2026_${o.week ?? 1}_${o.team ?? "ARI"}`, season: 2026, game_type: "REG", week: 1, player: o.pfr_player_id ?? "A", pfr_player_id: "A", position: "WR", team: "ARI", opponent: "SF",
  offense_snaps: 0, offense_pct: 0, defense_snaps: 0, defense_pct: 0, st_snaps: 0, st_pct: 0, ...o,
}).map(([k, v]) => [k, String(v)]));
const season = (lines: Over[], more: Partial<SnapSeason> = {}): SnapSeason => {
  const rows = parseSnapRows(lines.map(line));
  return { season: 2026, updated: "", rows, players: Object.fromEntries(rows.map((r) => [r.id, { name: r.id }])), schedule: { ARI: [1, 2, 3, 4] }, ...more };
};
const who = (s: SnapSeason, team: string, side: "offense" | "defense" = "offense") => Object.fromEntries(teamView(s, team)[side].groups.map((g) => [g.key, g.players.map((p) => p.id)]));

describe("positions", () => {
  it("groups every code the source uses", () => {
    const groups = { QB: "QB", RB: "RB", HB: "RB", FB: "RB", WR: "WR", TE: "TE", DL: "DL", DT: "DL", DE: "DL", NT: "DL", LB: "LB", ILB: "LB", MLB: "LB", OLB: "LB", CB: "CB", S: "S", FS: "S", SS: "S", DB: "DB", "RB/W": "RB", "CB/R": "CB", "DE/L": "DL" };
    for (const [pos, g] of Object.entries(groups)) expect(snapGroup(pos), pos).toBe(g);
    for (const pos of ["K", "P", "LS", "C", "G", "T", "OG", "OT", "OL", "C/G", ""]) expect(snapGroup(pos), pos).toBeNull();
  });
  it("knows a lineman's side but not a kicker's", () => {
    expect([sideOf("OT"), sideOf("CB"), sideOf("K"), sideOf("")]).toEqual(["offense", "defense", null, null]);
  });
  it("keeps a player whose position changes in one row, under his latest", () => {
    const s = season([{ week: 1, position: "LB", defense_snaps: 10, defense_pct: 1 }, { week: 2, position: "DL", defense_snaps: 20, defense_pct: 1 }]);
    const { groups } = teamView(s, "ARI").defense;
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: "DL", players: [{ total: 30 }] });
  });
  it("uses the player list when the position is blank", () => {
    expect(who(season([{ position: "", offense_snaps: 3, offense_pct: 1 }], { players: { A: { name: "A", pos: "QB" } } }), "ARI")).toEqual({ QB: ["A"] });
  });
});

describe("teams", () => {
  it("maps old and odd codes to today's teams", () => {
    expect(parseSnapRows(["LA", "STL", "SD", "OAK", "ARI"].map((team) => line({ team }))).map((r) => r.team)).toEqual(["LAR", "LAR", "LAC", "LV", "ARI"]);
    expect(parseSchedule([{ season: "2015", game_type: "REG", week: "1", away_team: "STL", home_team: "OAK" }], 2015)).toEqual({ LAR: [1], LV: [1] });
  });
  it("skips the playoffs", () => expect(parseSnapRows([line({ game_type: "WC" })])).toEqual([]));
  it("counts a traded player's snaps for each team apart", () => {
    const s = season([{ week: 1, team: "NO", offense_snaps: 26, offense_pct: 0.4 }, { week: 2, team: "DAL", offense_snaps: 12, offense_pct: 0.2 }]);
    expect(teamView(s, "NO").offense.groups[0].players[0]).toMatchObject({ total: 26, weeks: [[26, 0.4], null] });
    expect(teamView(s, "DAL").offense.groups[0].players[0].total).toBe(12);
  });
});

describe("cells", () => {
  it("shows each situation its own way", () => {
    expect(cellFor("game", [44, 0.59])).toEqual({ kind: "played", snaps: 44, pct: 0.59 });
    expect(cellFor("game", [0, 0])).toEqual({ kind: "zero", snaps: 0, pct: 0 });
    expect(cellFor("game", null)).toEqual({ kind: "dnp" });
    expect(cellFor("off", null)).toEqual({ kind: "dnp" });
    expect(cellFor("bye", null)).toEqual({ kind: "bye" });
    expect(cellFor("pending", null)).toEqual({ kind: "blank" });
  });
  it("calls a week a bye only when the schedule says so", () => {
    expect(weekState(2026, "ARI", 2, false, [1, 3])).toBe("bye");
    expect(weekState(2026, "ARI", 3, false, [1, 3])).toBe("pending");
    expect(weekState(2026, "ARI", 2, false, undefined)).toBe("pending");
    expect(weekState(2026, "ARI", 2, true, [1, 3])).toBe("game");
  });
  it("doesn't call the canceled 2022 Bills-Bengals game a bye", () => {
    expect(["BUF", "CIN"].map((t) => weekState(2022, t, 17, false, [1, 2]))).toEqual(["off", "off"]);
    expect(weekState(2022, "BUF", 7, false, [1, 2])).toBe("bye");
  });
});

describe("season share", () => {
  it("divides by team snaps only in games he has a row, never averaging weeks", () => {
    const s = season([
      { week: 1, pfr_player_id: "QB1", position: "QB", offense_snaps: 80, offense_pct: 1 }, { week: 2, pfr_player_id: "QB1", position: "QB", offense_snaps: 40, offense_pct: 1 }, { week: 3, pfr_player_id: "QB1", position: "QB", offense_snaps: 60, offense_pct: 1 },
      { week: 1, offense_snaps: 80, offense_pct: 1 }, { week: 2, offense_snaps: 0, offense_pct: 0 },
    ]);
    expect(teamView(s, "ARI").offense.groups.find((g) => g.key === "WR")!.players[0].pct).toBeCloseTo(80 / 120);
  });
  it("works out team snaps when nobody played them all", () => {
    expect(teamSnaps(parseSnapRows([line({ defense_snaps: 57, defense_pct: 0.95 }), line({ pfr_player_id: "B", defense_snaps: 6, defense_pct: 0.1 })]), "defense")).toBe(60);
    expect(teamSnaps([], "offense")).toBe(0);
  });
  it("fixes a listed share that can't be right", () => {
    expect(trueShare(3, 0.4, 51)).toBeCloseTo(3 / 51);
    expect(trueShare(44, 0.59, 75)).toBe(0.59);
  });
});

describe("two-way players", () => {
  it("lists him on the other side from 10% of one game's snaps, and leaves out trick plays", () => {
    const s = season([
      { pfr_player_id: "Hunter", offense_snaps: 6, offense_pct: 0.1, defense_snaps: 54, defense_pct: 0.9 }, { pfr_player_id: "Trick", offense_snaps: 60, offense_pct: 1, defense_snaps: 1, defense_pct: 0.02 },
      { pfr_player_id: "CB1", position: "CB", defense_snaps: 60, defense_pct: 1 },
    ]);
    expect(who(s, "ARI", "defense")).toEqual({ CB: ["CB1"], TWO: ["Hunter"] });
    expect(who(s, "ARI")).toEqual({ WR: ["Trick", "Hunter"] });
  });
});

it("writes the CSV with whole percents and quotes names with commas", () => {
  const s = season([{ offense_snaps: 60, offense_pct: 1 }], { players: { A: { name: "Smith, Jr.", espn: "9" } } });
  expect(snapsCsv(s).split("\n")[1]).toBe('2026,1,2026_1_ARI,"Smith, Jr.",A,9,WR,ARI,SF,60,100,0,0,0,0');
});

it("reads nflverse's update time", () => {
  expect(isoStamp("2026-12-29 07:01:13 EST")).toBe("2026-12-29T12:01:13.000Z");
  expect(() => isoStamp("soon")).toThrow();
});

describe("the daily job", () => {
  let dir = "";
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "snaps-")); vi.resetModules(); vi.stubEnv("ARCHIVE_DIR", dir); vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(async () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); await rm(dir, { recursive: true }); });
  const NOW = new Date("2014-10-01T12:00:00Z"); // two seasons to load
  const csv = (rows: Record<string, string>[]) => [Object.keys(line({})).join(","), ...rows.map((r) => Object.values(r).join(","))].join("\n");
  const serve = (stamp: string, snaps: Record<string, string>[] | number) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(String(url));
      if (url.includes("timestamp")) return new Response(JSON.stringify({ last_updated: stamp }));
      if (url.includes("snap_counts_")) return typeof snaps === "number" ? new Response("", { status: snaps }) : new Response(csv(snaps));
      if (url.includes("games.csv")) return new Response("season,game_type,week,away_team,home_team\n2013,REG,1,ARI,SF\n2014,REG,1,ARI,SF");
      if (url.includes("players.csv")) return new Response("pfr_id,espn_id,position\nA,9,WR");
      return new Response("{}");
    });
    return asked;
  };
  it("fills in missing seasons, skips when nothing changed, and keeps good data when a download is bad", async () => {
    const { runSnaps, snapSeason } = await import("@/lib/data/snapStore");
    const good = [line({ offense_snaps: 60, offense_pct: 1 }), line({ week: 2, offense_snaps: 50, offense_pct: 1 })];
    serve("2014-09-30 07:00:00 EDT", good);
    expect((await runSnaps(NOW)).loaded).toEqual({ 2013: 2, 2014: 2 });
    expect((await snapSeason(2014))?.players.A).toEqual({ name: "A", espn: "9", pos: "WR" });

    const quiet = serve("2014-09-30 07:00:00 EDT", good);
    expect((await runSnaps(NOW)).loaded).toEqual({});
    expect(quiet).toHaveLength(1);

    for (const bad of [[], [good[0]], 500]) {
      serve("2014-10-01 07:00:00 EDT", bad);
      const r = await runSnaps(NOW);
      expect(r.loaded).toEqual({});
      expect(Object.keys(r.errors)).toEqual(["2014"]);
      expect((await snapSeason(2014))?.rows).toHaveLength(2);
    }
    serve("2014-10-01 07:00:00 EDT", good); // tried again once the source is healthy
    expect((await runSnaps(NOW)).loaded).toEqual({ 2014: 2 });
  });
});
