import { describe, expect, it } from "vitest";
import { avgMinutes, minutesGames } from "@/lib/minutes";
import type { GameLog } from "@/lib/types";

const g = (date: string, season: number, minutes?: number): GameLog => ({ date, season, minutes, oppId: "NBA-DAL", home: true, stats: {} });

describe("Minutes tab", () => {
  const logs = [g("2026-03-01", 2025, 38), g("2026-12-20", 2026, 30), g("2026-12-22", 2026, 0), g("2026-12-23", 2026), g("2026-12-25", 2026, 25)];
  it("shows this season only, without games he sat out", () => {
    expect(minutesGames(logs, 2026).map((x) => x.date)).toEqual(["2026-12-20", "2026-12-25"]);
  });
  it("averages the games shown", () => {
    expect(avgMinutes(minutesGames(logs, 2026))).toBe(27.5);
    expect(avgMinutes([])).toBeNull();
  });
});
