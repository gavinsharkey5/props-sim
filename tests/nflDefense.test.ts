import { describe, expect, it } from "vitest";
import box from "./fixtures/nfl-box-car-cin.json";
import positions from "./fixtures/nfl-positions-car-cin.json";
import { easternDate } from "@/lib/data/espn";
import { nflDefenseRows, nflDefenseTables, parseNflBox, withPositions, type NflBoxGame, type NflSummary } from "@/lib/data/nflDefense";
import { dvpRankFor } from "@/lib/evaluate";
import { MARKET_BY_KEY } from "@/lib/markets";
import { posGroup, posGroupsFor } from "@/lib/positions";
import type { SlateBase } from "@/lib/data/provider";

const raw = parseNflBox("401873129", box as NflSummary)!;
const [game] = withPositions([raw], positions as Record<string, string>);

describe("NFL box score", () => {
  it("merges passing, rushing and receiving by player", () => {
    expect(raw.date).toBe("2026-12-20");
    expect(raw.t.map((t) => t.tid).sort()).toEqual(["NFL-CAR", "NFL-CIN"]);
    const car = game.t.find((t) => t.tid === "NFL-CAR")!.p;
    const hubbard = car.find((r) => r.name === "Chuba Hubbard")!;
    expect(hubbard).toMatchObject({ group: "RB", stats: { rush_yds: 100, rush_att: 19, rush_td: 2, rush_long: 32 } });
    expect(hubbard.stats.td).toBe(hubbard.stats.rush_td + hubbard.stats.rec_td);
    expect(car.find((r) => r.name === "Bryce Young")).toMatchObject({ group: "QB", stats: { pass_cmp: 23, pass_att: 31, pass_yds: 340, pass_td: 4, pass_int: 0 } });
    expect(car.find((r) => r.name === "Tetairoa McMillan")).toMatchObject({ group: "WR", stats: { rec: 5, rec_yds: 171, tgt: 6, rec_long: 56 } });
  });

  it("reads interceptions thrown, not the defensive block", () => {
    expect(game.t.find((t) => t.tid === "NFL-CIN")!.p.find((r) => r.name === "Joe Burrow")!.stats.pass_int).toBe(1);
    expect(raw.t.flatMap((t) => t.p).some((r) => r[1] === "Chau Smith-Wade")).toBe(false);
  });

  it("dates night games by US Eastern time", () => {
    expect(easternDate("2026-11-20T01:15Z")).toBe("2026-11-19");
    expect(easternDate("")).toBe("");
  });

  it("rejects a summary without both teams", () => {
    expect(parseNflBox("1", { header: { competitions: [{ date: "2026-12-20T18:00Z" }] }, boxscore: { players: [] } })).toBeNull();
  });
});

const row = (id: string, group: "QB" | "RB" | "WR" | "TE", stats: Record<string, number>) => {
  const s: Record<string, number> = { pass_yds: 0, pass_td: 0, pass_att: 0, pass_cmp: 0, pass_int: 0, rush_yds: 0, rush_att: 0, rush_td: 0, rush_long: 0, rec: 0, rec_yds: 0, rec_td: 0, rec_long: 0, tgt: 0, ...stats };
  return { id, name: id, group, stats: { ...s, td: s.rush_td + s.rec_td } };
};
const games: NflBoxGame[] = [
  { id: "1", date: "2026-09-13", t: [
    { tid: "A", p: [row("starter", "RB", { rush_att: 20, rush_yds: 100, rush_long: 30, rush_td: 1 }), row("backup", "RB", { rush_att: 2, rush_yds: 4, rush_long: 3 })] },
    { tid: "B", p: [row("b1", "RB", { rush_att: 10, rush_yds: 40, rush_long: 12 })] },
  ] },
  { id: "2", date: "2026-09-20", t: [
    { tid: "C", p: [row("c1", "RB", { rush_att: 15, rush_yds: 60, rush_long: 10, rec_td: 1 })] },
    { tid: "B", p: [row("b1", "RB", { rush_att: 10, rush_yds: 40, rush_long: 12 })] },
  ] },
];

describe("NFL defense vs position", () => {
  const t = nflDefenseTables(games);
  it("adds up the position and divides by the defense's games", () => {
    expect(t.teams).toBe(3);
    expect(t.allowed.B.RB.rush_yds).toBe((104 + 60) / 2); // not the 54.7 average per player
    expect(t.allowed.B.RB.rush_att).toBe(37 / 2);
    expect(t.allowed.B.RB.td).toBe(1);
  });
  it("averages the longest play of each game", () => expect(t.allowed.B.RB.rush_long).toBe((30 + 10) / 2));
  it("ranks 1 = allows least, ties share the better rank", () => {
    expect([t.dvp.A.RB.rush_yds, t.dvp.C.RB.rush_yds, t.dvp.B.RB.rush_yds]).toEqual([1, 1, 3]);
  });
  it("lists games newest first with season averages", () => {
    const rows = nflDefenseRows(games, "B", "RB");
    expect(rows.map((r) => r.name)).toEqual(["c1", "starter", "backup"]);
    expect(nflDefenseRows(games, "A", "RB")[0].avg.rush_yds).toBe(40);
  });
});

describe("rank for a market", () => {
  const slate = { sport: "NFL", dvp: { X: { RB: { rush_yds: 13, rush_td: 30, rec_td: 2, td: 8 } } } } as unknown as SlateBase;
  const rank = (pos: string, m: string) => dvpRankFor(slate, "X", pos, MARKET_BY_KEY[m]);
  it("uses total touchdowns for every TD market", () => {
    expect(["anytime_td", "first_td", "two_td"].map((m) => rank("RB", m))).toEqual([8, 8, 8]);
  });
  it("counts fullbacks as running backs, and gives kickers and unknown positions no rank", () => {
    expect(rank("FB", "rush_yds")).toBe(13);
    expect(rank("K", "kick_pts")).toBeNull();
    expect(rank("", "rush_yds")).toBeNull();
    expect(rank("RB", "pass_long")).toBeNull();
  });
  it("keeps NBA groups as they were", () => {
    expect(["PG", "SG", "SF", "PF", "C", "F-C", "G-F"].map((p) => posGroup("NBA", p))).toEqual(["G", "G", "F", "F", "C", "C", "G"]);
    expect(posGroupsFor("CFB")).toEqual([]);
    expect(posGroup("CFB", "QB")).toBeNull();
  });
});
