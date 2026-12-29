import { describe, expect, it } from "vitest";
import { espnGameUrl, gameDay } from "@/lib/espnGame";
import type { ScoreboardGame } from "@/lib/data/espn";

const game = (espnId: string, state: ScoreboardGame["state"], a: string, h: string): ScoreboardGame =>
  ({ espnId, date: "", state, teams: [{ teamId: "1", abbr: a, home: false }, { teamId: "2", abbr: h, home: true }] });
const games = [game("11", "post", "NOP", "TOR"), game("22", "in", "GSW", "PHX"), game("33", "pre", "MIN", "DEN")];

describe("ESPN game links", () => {
  it("opens the box score once the game is over, for either team", () => {
    expect(espnGameUrl("NBA", "2026-12-28", "NBA-TOR", games)).toBe("https://www.espn.com/nba/boxscore/_/gameId/11");
    expect(espnGameUrl("NBA", "2026-12-28", "NBA-NOP", games)).toBe("https://www.espn.com/nba/boxscore/_/gameId/11");
  });
  it("opens Gamecast before and during the game", () => {
    expect(espnGameUrl("NBA", "2026-12-28", "NBA-PHX", games)).toBe("https://www.espn.com/nba/game/_/gameId/22");
    expect(espnGameUrl("NBA", "2026-12-28", "NBA-DEN", games)).toBe("https://www.espn.com/nba/game/_/gameId/33");
  });
  it("falls back to that day's scores", () => {
    expect(espnGameUrl("CFB", "2026-12-19", "CFB-XYZ", [])).toBe("https://www.espn.com/college-football/scoreboard/_/date/20261219");
  });
  it("puts a late start on the US day", () => {
    expect(gameDay("2026-12-29T03:40:00Z")).toBe("2026-12-28");
    expect(gameDay("2026-12-27")).toBe("2026-12-27");
    expect(gameDay("nope")).toBe("");
  });
});
