import { describe, expect, it } from "vitest";
import { teamMinutes, todaysRows } from "@/lib/lineupMinutes";
import type { ProjectionSet } from "@/store/app";

const row = (name: string, team: string, minutes?: number, pts = 1) => ({ name, team, pos: "G-F", minutes, values: { pts }, playerId: null, matchScore: 0, sds: {} });
const team = { abbr: "NOP", confirmed: true, starters: ["Nic Claxton", "Jalen Williams", "A Bee"].map((name) => ({ name, pos: "PG" })), sidelined: [{ name: "Out Guy", pos: "F", status: "Out" }, { name: "Maybe Guy", pos: "F", status: "Questionable" }] };

describe("minutes and bench on Lineups", () => {
  it("matches the lineup's names, and puts everyone else on the bench by minutes", () => {
    const got = teamMinutes(team, [row("Nicolas Claxton", "NOP", 30.25), row("Jaylin Williams", "NO", 12), row("A Bee Jr.", "NOP", 33), row("Low Man", "NOP", 0.4), row("Sixth Man", "NOP", 24), row("Maybe Guy", "NOP", 20), row("Other Team", "LAL", 35)]);
    expect(got.minutes).toEqual({ "Nic Claxton": 30.25, "A Bee": 33, "Maybe Guy": 20 });
    expect(got.bench).toEqual([{ name: "Sixth Man", pos: "G", min: 24 }, { name: "Jaylin Williams", pos: "G", min: 12 }]);
  });
  it("still lists the bench when the file has no minutes", () => {
    const got = teamMinutes(team, [row("Small", "NOP", undefined, 3), row("Big", "NOP", undefined, 9)]);
    expect(got).toEqual({ minutes: {}, bench: [{ name: "Big", pos: "G" }, { name: "Small", pos: "G" }] });
  });
  it("uses only today's file", () => {
    const now = Date.parse("2026-12-31T20:00:00Z");
    const set = (id: string, createdAt: string, extra = {}) => ({ id, name: id, sport: "NBA", createdAt, rows: [row(id, "NOP", 5)], ...extra }) as ProjectionSet;
    const sets = [set("new", "2026-12-31T17:00:00Z"), set("old", "2026-12-30T17:00:00Z"), set("mix", "2026-12-30T17:00:00Z", { rows: [], blend: [{ setId: "old", weight: 1 }, { setId: "new", weight: 3 }] })];
    expect(["new", "old", "mix", "none"].map((id) => todaysRows(id, sets, now).map((r) => r.name))).toEqual([["new"], [], ["new"], []]);
  });
});
