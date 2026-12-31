import { describe, expect, it } from "vitest";
import { redZoneCounter, redZoneCsv, redZoneView, type Play, type RedZoneSeason } from "@/lib/redZone";
import type { SnapRow, SnapSeason } from "@/lib/snapCounts";

const BLANK = { game_id: "G1", week: "1", season_type: "REG", home_team: "LA", away_team: "SF", posteam: "LA", defteam: "SF", yardline_100: "10", play_type: "pass", two_point_attempt: "0", sack: "0", pass_attempt: "1", passer_player_id: "q", passer_player_name: "Q", receiver_player_id: "w", receiver_player_name: "W", complete_pass: "1", rusher_player_id: "", rusher_player_name: "" } satisfies Play;
const pass = (o: Partial<Play> = {}): Play => ({ ...BLANK, ...o });
const run = (o: Partial<Play> = {}): Play => ({ ...BLANK, play_type: "run", pass_attempt: "0", passer_player_id: "NA", receiver_player_id: "NA", rusher_player_id: "r", rusher_player_name: "R", ...o });
const who = new Map([["q", { id: "Q1", name: "Quinn", pos: "QB" }], ["w", { id: "W1", name: "Will", pos: "WR" }], ["r", { id: "R1", name: "Rob", pos: "RB" }]]);
const count = (plays: Play[]): RedZoneSeason => { const c = redZoneCounter(who); plays.forEach(c.play); return { season: 2026, updated: "", ...c.done() }; };
const snap = (id: string, week: number, pos: string): SnapRow => ({ game: `G${week}`, week, team: "LAR", opp: "SF", id, pos, off: 30, offPct: 0.5, def: 0, defPct: 0, st: 0, stPct: 0 });
const snaps: SnapSeason = { season: 2026, updated: "", rows: [1, 2].flatMap((w) => [snap("Q1", w, "QB"), snap("W1", w, "WR"), snap("R1", w, "RB")]), players: {}, schedule: { LAR: [1, 2] } };

describe("red zone", () => {
  it("counts passes, carries and targets from the 20 in", () => {
    const z = count([pass(), pass({ yardline_100: "20", complete_pass: "0" }), run(), pass({ yardline_100: "21" }), pass({ yardline_100: "NA" })]);
    expect(z.rows.map((r) => [r.id, r.team, r.pass, r.rush, r.tgt, r.rec])).toEqual([["Q1", "LAR", 2, 0, 0, 0], ["W1", "LAR", 0, 0, 2, 1], ["R1", "LAR", 0, 1, 0, 0]]);
  });

  it("leaves out sacks, two-point tries, wiped-out plays and the playoffs", () => {
    expect(count([pass({ sack: "1", receiver_player_id: "" }), pass({ two_point_attempt: "1" }), run({ play_type: "no_play" }), run({ season_type: "POST" })]).rows).toEqual([]);
  });

  it("shares are out of the team's plays, and a pass is one play", () => {
    const v = redZoneView(count([pass(), pass({ receiver_player_id: "" }), run(), run()]), snaps, "LAR");
    const of = (show: "all" | "rush" | "targets") => Object.fromEntries(v[show].groups.map((g) => [g.key, g.players[0].weeks[0]]));
    expect(of("all")).toEqual({ QB: [2, 0.5], RB: [2, 0.5], WR: [1, 0.25] });
    expect(of("rush")).toEqual({ RB: [2, 1] });
    expect(of("targets")).toEqual({ WR: [1, 1] });
  });

  it("shows 0, not a bye, for a game without a red zone play", () => {
    const v = redZoneView(count([run(), run({ game_id: "G2", week: "2", yardline_100: "60" })]), snaps, "LAR");
    expect(v.weeks).toEqual(["game", "game"]);
    expect(v.all.groups[0].players[0].weeks).toEqual([[1, 1], [0, 0]]);
    expect(v.all.groups[0].sum!.weeks[1]).toEqual([0, 0]);
  });

  it("writes the CSV", () => {
    expect(redZoneCsv(count([pass(), run()]), snaps).split("\n")[1]).toBe("2026,1,G1,Quinn,,,QB,LAR,SF,1,0,0,0,1,50");
  });
});
