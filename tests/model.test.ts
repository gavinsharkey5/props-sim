import { describe, expect, it } from "vitest";
import { nameKey, parseModel, teamKey } from "@/lib/model/parse";
import { playerModel } from "@/lib/model/lookup";

const H = ["Rank", "Player", "Team", "Age", "MaddenOVR", "TgtShare", "EPA_per_Opp", "ProductionScore", "EfficiencyScore", "GamesMissed_24_25", "Rookie2026", "TalentScore"];
const wb = {
  wr_rank: [H, [1, "Puka Nacua", "LA", 25.3, 98, 0.255, 0.611, 80, 70, 7, false, 90], [9, "Davante Adams", "LA", 33, 88, 0.2, 0.2, 60, 60, 0, false, 70]],
  rb_rank: [H, [1, "Kyren Williams", "LA", 26, 85, 0.1, 0.05, 70, 60, 1, false, 72]],
  te_rank: [H],
  ol_rank_2026: [["Abbreviation", "OL Rank"], ["LAR", 8], ["MIN", 7]],
  opc_rank: [["Abbreviation", "PC Name", "Rank", "Pace Rank"], ["LAR", "sean_mcvay", 1, 6]],
  dpc_rank: [["Abbreviation", "PC Name", "Rank"], ["MIN", "brian_flores", 1]],
  opc_passing_profiles_current: [["team", "play_caller_id", "play_caller", "data_status", "pc_seasons", "prior_teams", "top_target_share", "wr1_share"], ["LAR", "sean_mcvay", "Sean McVay", "HISTORY", 9, "", 0.27, 0.26]],
  opc_rush_profile_current: [["team", "lead_back_carry_share"], ["LAR", 0.62]],
  oc_pace_and_effeciency: [["season", "team", "play_caller_id", "neutral_pass_rate", "plays_per_game"], [2024, "LA", "sean_mcvay", 0.55, 62], [2025, "LA", "sean_mcvay", 0.6, 64]],
};

describe("model workbook", () => {
  const m = parseModel(wb, "test.xlsx");
  it("normalizes teams and names", () => {
    expect(teamKey("LA")).toBe("LAR");
    expect(nameKey("Marvin Harrison Jr.")).toBe(nameKey("marvin harrison"));
    expect(m.players.map((p) => p.team)).toEqual(["LAR", "LAR", "LAR"]);
  });
  it("joins play-caller, pace (latest season) and ranks per team", () => {
    const t = m.teams.LAR;
    expect(t.oc).toMatchObject({ id: "sean_mcvay", name: "Sean McVay", rank: 1, paceRank: 6 });
    expect(t.pace).toMatchObject({ season: 2025, passRate: 0.6, plays: 64 });
    expect(t.olRank).toBe(8);
    expect(m.teams.MIN.dc).toMatchObject({ name: "Brian Flores", rank: 1 });
  });
  it("gives a player his role and the OC's usual share for it", () => {
    const pm = playerModel(m, "Puka Nacua", "LAR", "WR", "MIN")!;
    expect(pm.role).toBe("WR1");
    expect(pm.usual?.value).toBe(0.26);
    expect(pm.opp?.dc?.rank).toBe(1);
    expect(playerModel(m, "Davante Adams", "LAR", "WR")!.role).toBe("WR2");
    expect(playerModel(m, "Kyren Williams", "LAR", "RB")!.usual?.value).toBe(0.62);
    expect(playerModel(m, "Nobody", "LAR")).toBeNull();
  });
});
