import { describe, expect, it } from "vitest";
import { mockProvider } from "@/lib/data/mock";
import { templateCsv, templateStats } from "@/lib/projectionTemplate";
import { autoMap, buildRows, parseCsvText } from "@/lib/projections";
import type { Sport } from "@/lib/types";

describe.each<Sport>(["NFL", "NBA", "CFB"])("%s projections template", (sport) => {
  it("uploads cleanly once filled in: every column is recognized and every player matches", async () => {
    const slate = await mockProvider.getSlate(sport);
    const file = parseCsvText(templateCsv(slate, sport));
    const map = autoMap(file.columns, sport);
    for (const s of templateStats(sport)) expect(map[s.key], s.key).toBe(s.label);
    const players = Object.values(slate.players);
    expect(file.rows.length).toBeGreaterThan(0);
    expect(file.rows.some((r) => ["DB", "LB", "DL"].includes(r.Position))).toBe(false);
    expect(buildRows(file, map, sport, players, slate.teams, {})).toEqual([]); // blank: nothing projected yet
    const stat = templateStats(sport)[0];
    for (const r of file.rows) r[stat.label] = "12.5";
    const rows = buildRows(file, map, sport, players, slate.teams, {});
    expect(rows.length).toBe(file.rows.length);
    expect(rows.every((r) => r.playerId && r.values[stat.key] === 12.5)).toBe(true);
  });
});
