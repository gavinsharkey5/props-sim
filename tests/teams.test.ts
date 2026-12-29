import { describe, expect, it } from "vitest";
import { teamByAbbr } from "@/lib/teams";

describe("teamByAbbr", () => {
  it("finds the right team and ESPN logo in each sport", () => {
    expect(teamByAbbr("NBA", "GSW")).toMatchObject({ name: "Golden State Warriors", logo: "https://a.espncdn.com/i/teamlogos/nba/500/gs.png" });
    expect(teamByAbbr("NBA", "DET")?.name).toBe("Detroit Pistons");
    expect(teamByAbbr("NFL", "DET")).toMatchObject({ name: "Detroit Lions", logo: "https://a.espncdn.com/i/teamlogos/nfl/500/det.png" });
  });
  it("gives nothing for a team or sport it doesn't know", () => {
    expect(teamByAbbr("NBA", "XYZ")).toBeUndefined();
    expect(teamByAbbr("CFB", "ORE")).toBeUndefined();
  });
});
