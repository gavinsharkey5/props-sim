import { describe, expect, it } from "vitest";
import { rankUnits } from "@/lib/data/unitRanks";

// T0 has the best offense and T31 the worst; each plays the next team, so T1 (facing T0) has the worst defense
const names = Array.from({ length: 32 }, (_, i) => (i === 5 ? "LA" : `T${i}`));
const row = (i: number, more = {}) => ({ season_type: "REG", team: names[i], opponent_team: names[(i + 1) % 32], passing_epa: String(20 - i), rushing_epa: "0", attempts: "30", sacks_suffered: "2", carries: "28", ...more });
const rows = names.map((_, i) => row(i));

describe("overall offense and defense ranks", () => {
  it("ranks the offense by what it gains and the defense by what it allows", () => {
    const r = rankUnits(rows);
    expect([r.T0.off.all, r.T0.def.all]).toEqual([1, 1]); // faced T31, the worst offense
    expect([r.T1.off.all, r.T1.def.all]).toEqual([2, 32]);
    expect(r.LAR.off.all).toBe(6);
    expect(r.LA).toBeUndefined();
  });
  it("goes by each play, not the total", () => {
    const r = rankUnits([...rows.slice(1), row(0, { attempts: "3000" })]);
    expect(r.T0.off.all).toBeGreaterThan(1);
  });
  it("ranks passes and runs by themselves", () => {
    const r = rankUnits(names.map((_, i) => row(i, { rushing_epa: String(i) }))); // the better they pass, the worse they run
    expect(r.T0.off).toMatchObject({ pass: 1, run: 32 });
    expect(r.T1.def).toMatchObject({ pass: 32, run: 1 }); // faced T0
  });
  it("leaves out the playoffs, and shows nothing until all 32 teams have played", () => {
    expect(rankUnits([...rows, row(31, { season_type: "POST", passing_epa: "900" })])).toEqual(rankUnits(rows));
    expect(rankUnits(rows.slice(1))).toEqual({});
  });
});
