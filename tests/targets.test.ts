import { describe, expect, it } from "vitest";
import { cellFor, type SnapRow, type SnapSeason } from "@/lib/snapCounts";
import { parsePassYds, parseTargets, targetView, targetsCsv, type TargetSeason } from "@/lib/targets";

const line = (o: Record<string, string | number>) => Object.fromEntries(Object.entries({ season_type: "REG", player_id: "g1", player_display_name: "Player", position: "WR", week: 1, game_id: "G", team: "ARI", opponent_team: "SF", targets: 5, receptions: 3, receiving_yards: 40, ...o }).map(([k, v]) => [k, String(v)]));
const pfr = new Map([["g1", "A"], ["g2", "B"], ["g3", "C"]]);
const targets = (lines: Record<string, string | number>[]): TargetSeason => ({ season: 2026, updated: "", rows: parseTargets(lines.map(line), pfr) });
const snap = (id: string, week: number, o: Partial<SnapRow> = {}): SnapRow => ({ game: "G", week, team: "ARI", opp: "SF", id, pos: "WR", off: 30, offPct: 0.5, def: 0, defPct: 0, st: 0, stPct: 0, ...o });
const snaps = (rows: SnapRow[], schedule: Record<string, number[]> = { ARI: [1, 2, 4] }): SnapSeason => ({ season: 2026, updated: "", rows, players: { A: { name: "Site Name", espn: "9" } }, schedule });

describe("targets", () => {
  it("reads regular-season targets with today's team codes and the snap counts' ids", () => {
    const rows = parseTargets([line({ team: "LA" }), line({ season_type: "POST" }), line({ targets: 0 }), line({ player_id: "new" })], pfr);
    expect(rows.map((r) => [r.team, r.id])).toEqual([["LAR", "A"], ["ARI", "new"]]);
  });

  it("tells a game without a target from a missed one, and only counts games he was active in", () => {
    const t = targets([{ week: 1, targets: 10 }, { week: 1, player_id: "g2", targets: 10 }, { week: 2, player_id: "g2", targets: 20 }, { week: 4, player_id: "g2", targets: 40 }]);
    const v = targetView(t, snaps([snap("A", 1), snap("A", 2), snap("B", 1), snap("B", 2), snap("B", 4)]), "ARI");
    const a = v.targets.groups[0].players.find((p) => p.id === "A")!;
    expect(v.weeks).toEqual(["game", "game", "bye", "game"]);
    expect(a).toMatchObject({ name: "Site Name", espn: "9", total: 10, weeks: [[10, 0.5], [0, 0], null, null] });
    expect(a.pct).toBeCloseTo(10 / 40); // weeks 1 and 2, not the 40 he missed
  });

  it("leaves a cell blank, not a dash, when the snap counts aren't in yet", () => {
    const v = targetView(targets([{ week: 1 }, { week: 2, player_id: "g2" }]), snaps([snap("A", 1), snap("B", 1)]), "ARI");
    expect(v.weeks).toEqual(["game", "early"]);
    expect(cellFor(v.weeks[1], v.targets.groups[0].players.find((p) => p.id === "A")!.weeks[1])).toEqual({ kind: "blank" });
    expect(cellFor("early", [3, 0.2])).toEqual({ kind: "played", snaps: 3, pct: 0.2 });
  });

  it("groups by the snap counts' position and puts anyone unusual under Other", () => {
    const t = targets([{ position: "CB" }, { player_id: "g2", position: "OT", targets: 1 }, { player_id: "g3", position: "FB", targets: 2 }]);
    const v = targetView(t, snaps([snap("A", 1, { pos: "WR" }), snap("B", 1, { pos: "T" })]), "ARI");
    expect(v.targets.groups.map((g) => [g.key, g.players.map((p) => p.id)])).toEqual([["RB", ["C"]], ["WR", ["A"]], ["OTHER", ["B"]]]);
  });

  it("lists skill players who played without a target, and adds up each group", () => {
    const v = targetView(targets([{ targets: 6 }, { player_id: "g3", position: "RB", targets: 2 }]), snaps([snap("A", 1), snap("B", 1), snap("C", 1, { pos: "RB" }), snap("D", 1, { pos: "T" }), snap("E", 1, { off: 0 })]), "ARI");
    const wr = v.targets.groups.find((g) => g.key === "WR")!;
    expect(wr.players.map((p) => [p.id, p.total])).toEqual([["A", 6], ["B", 0]]);
    expect(wr.sum).toMatchObject({ name: "WR Totals", total: 6, pct: 0.75, weeks: [[6, 0.75]] });
  });

  it("adds up a team's passers, regular season only", () => {
    const p = (o: Record<string, string>) => ({ season_type: "REG", game_id: "G", team: "LA", attempts: "20", passing_yards: "150", ...o });
    expect(parsePassYds([p({}), p({ attempts: "2", passing_yards: "30" }), p({ season_type: "POST" }), p({ attempts: "0", passing_yards: "" })])).toEqual({ "G LAR": 180 });
  });

  it("counts a traded player's targets for each team apart", () => {
    const t = targets([{ week: 1, team: "NO", targets: 4 }, { week: 2, team: "DAL", targets: 7 }]);
    expect(["NO", "DAL"].map((x) => targetView(t, snaps([]), x).targets.groups[0].players[0].total)).toEqual([4, 7]);
  });

  it("writes the CSV", () => {
    expect(targetsCsv(targets([{ targets: 1 }, { player_id: "g2", targets: 2 }]), snaps([])).split("\n")[1]).toBe("2026,1,G,Site Name,A,9,WR,ARI,SF,1,33.3,3,40");
  });
});
