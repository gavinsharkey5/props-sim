import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit";
import { MARKET_BY_KEY } from "@/lib/markets";
import { autoMap } from "@/lib/projections";
import { DEFAULT_SIM_SETTINGS } from "@/lib/sim";

describe("short market names", () => {
  it("still reads projection files saved with the old long names", () => {
    const nba = { fg3m: "3-Pointers Made", fg3a: "3-Point Attempts", fga: "Field Goal Attempts", ftm: "Free Throws Made" };
    const nfl = { pass_yds: "Passing Yards", pass_td: "Passing TDs", pass_att: "Pass Attempts", pass_cmp: "Completions", pass_int: "Interceptions", pass_long: "Longest Completion",
      rush_yds: "Rushing Yards", rush_att: "Rush Attempts", rush_td: "Rushing TDs", rush_long: "Longest Rush", rec_yds: "Receiving Yards", rec: "Receptions", rec_td: "Receiving TDs",
      rec_long: "Longest Reception", kick_pts: "Kicking Points", fgm: "Field Goals Made" };
    expect(autoMap(Object.values(nba), "NBA")).toMatchObject(nba);
    expect(autoMap(Object.values(nfl), "NFL")).toMatchObject(nfl);
  });
  it("lets an audit file use the new names", () => {
    for (const [sport, key] of [["NBA", "pra"], ["NBA", "fg3m"], ["NFL", "pass_yds"], ["NFL", "pass_cmp"], ["NFL", "rush_yds"], ["NFL", "rush_att"], ["NFL", "rec_yds"], ["NFL", "rec"]]) {
      const csv = `sport,market,player,position,team,proj_1_label,proj_1,line,fair_over\n${sport},${MARKET_BY_KEY[key].label},A Player,,X,x,20,19.5,-110`;
      expect(runAudit(csv, DEFAULT_SIM_SETTINGS).lines[0].marketKey, key).toBe(key);
    }
  });
});
