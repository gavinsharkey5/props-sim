import { describe, expect, it } from "vitest";
import { startersBySnaps } from "../src/lib/data/snaps";
import { depthStarters, startsHalf } from "../src/lib/data/starters";

describe("starters for the injury bar", () => {
  it("takes the first player at each offensive spot on the depth chart", () => {
    const at = (...ids: string[]) => ({ athletes: ids.map((id) => ({ id })) });
    expect(depthStarters("NFL", { depthchart: [{ positions: { lcb: at("cb") } }, { positions: { pr: at("ret") } }, { positions: { qb: at("q1", "q2"), wr1: at("w1", "w2"), wr3: at("w3"), te: at() } }] })).toEqual(["q1", "w1", "w3"]);
    expect(depthStarters("NBA", { depthchart: [{ positions: { pg: at("a", "b"), c: at("c") } }] })).toEqual(["a", "c"]);
    expect(depthStarters("NBA", null)).toEqual([]);
  });
  it("uses snap share, and season snaps for QBs", () => {
    const row = (id: string, position: string, pct: number) => ({ pfr_player_id: id, position, team: "NE", game_type: "REG", offense_pct: String(pct), offense_snaps: String(pct * 60) });
    const rows = [
      ...[1, 1, 1].map((p) => row("maye", "QB", p)), ...[1, 1].map((p) => row("fillin", "QB", p)),
      ...[0.9, 0.95, 0.1].map((p) => row("wr", "WR", p)), ...[0.2, 0.3, 0.8].map((p) => row("backup", "RB", p)), row("corner", "CB", 0.9),
    ];
    const ids = Object.fromEntries(rows.map((r) => [r.pfr_player_id, r.pfr_player_id]));
    expect(startersBySnaps(rows, ids).sort()).toEqual(["maye", "wr"]);
  });
  it("counts an NBA player who started half his games", () => {
    const s = (gamesPlayed: number, gamesStarted: number) => ({ splits: { categories: [{ stats: [{ name: "gamesPlayed", value: gamesPlayed }, { name: "gamesStarted", value: gamesStarted }] }] } });
    expect([startsHalf(s(15, 15)), startsHalf(s(24, 9)), startsHalf(s(0, 0)), startsHalf(null)]).toEqual([true, false, false, false]);
  });
});
