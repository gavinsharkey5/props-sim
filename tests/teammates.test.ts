import { describe, expect, it } from "vitest";
import { together } from "@/lib/teammates";
import { parseGameLog } from "@/lib/data/espn";
import type { GameLog } from "@/lib/types";

const g = (date: string, season: number, teamId = "NBA-DEN", oppId = "NBA-MIN", minutes = 30): GameLog => ({ date, season, oppId, home: true, minutes, teamId, stats: {} });
const ask = (game: GameLog, logs: GameLog[], older = true, now = "NBA-DEN") => together(game, "NBA-DEN", { logs, older }, now, 2025, 2026);

describe("with and without a teammate", () => {
  it("splits games he played from games he missed", () => {
    const mate = [g("2026-11-01", 2026), g("2026-11-05", 2026)];
    expect(ask(g("2026-11-01", 2026), mate)).toBe("with");
    expect(ask(g("2026-11-03", 2026), mate)).toBe("without");
    expect(ask(g("2026-11-09", 2026), mate)).toBe("without"); // out since
  });
  it("counts a 0-minute game as missed", () => {
    expect(ask(g("2026-11-01", 2026), [g("2026-11-01", 2026, "NBA-DEN", "NBA-MIN", 0)])).toBe("without");
  });
  it("doesn't call it a missed game when he was on another team", () => {
    const traded = [g("2026-11-02", 2026, "NBA-ORL", "NBA-LAL"), g("2026-12-02", 2026)];
    expect(ask(g("2026-11-01", 2026), traded)).toBeNull(); // before the trade
    expect(ask(g("2026-11-20", 2026), traded)).toBeNull(); // around the trade: can't tell
    expect(ask(g("2026-12-05", 2026), traded)).toBe("without");
    expect(ask(g("2026-11-02", 2026, "NBA-DEN", "NBA-MIN"), traded)).toBeNull(); // both played that day, for different teams
  });
  it("counts a whole missed season only if he was here before and after", () => {
    expect(ask(g("2026-01-05", 2025), [g("2025-01-05", 2024), g("2026-11-05", 2026)])).toBe("without");
    expect(ask(g("2026-01-05", 2025), [g("2025-01-05", 2024, "NBA-ORL"), g("2026-11-05", 2026)])).toBeNull();
    expect(ask(g("2026-01-05", 2025), [g("2026-11-05", 2026)])).toBeNull(); // no games before: likely a rookie
    expect(ask(g("2026-11-05", 2026), [g("2026-01-05", 2025)])).toBe("without"); // out all year so far
  });
  it("leaves older games out when his didn't load", () => {
    expect(ask(g("2020-01-05", 2019), [g("2026-11-05", 2026)], false)).toBeNull();
  });
  it("reads the team a game was played for, in our codes", () => {
    const [log] = parseGameLog({ names: ["points"], events: { 1: { gameDate: "2026-12-28T01:00:00Z", atVs: "vs", opponent: { id: "11" }, team: { abbreviation: "GS" } } }, seasonTypes: [{ displayName: "2026-27 Regular Season", categories: [{ events: [{ eventId: "1", stats: ["20"] }] }] }] }, () => "NBA-IND");
    expect(log).toMatchObject({ date: "2026-12-27", teamId: "NBA-GSW" });
  });
});
