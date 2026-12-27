import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { EspnInjury } from "@/lib/data/news";
import { injuriesFinal, undecidedByTeam } from "@/lib/paper/injuries";

const inj = (id: string, team: string, status: string, date = "2026-12-27T12:00Z"): EspnInjury =>
  ({ id: `${id}-${date}`, status, date, athlete: { id, displayName: `P${id}`, team: { abbreviation: team } } });
const start = "2026-12-27T18:00:00Z";
const at = (min: number) => new Date(Date.parse(start) - min * 60_000);
const final = (list: EspnInjury[], min = 45) => injuriesFinal(undecidedByTeam("NFL", list), ["ATL", "TB"], start, at(min));

describe("paper trades wait for final injuries", () => {
  it("allows a game once everyone is in or out", () => {
    expect(final([inj("1", "ATL", "Out"), inj("2", "TB", "Active"), inj("3", "TB", "Injured Reserve"), inj("4", "ATL", "Suspension")])).toBe(true);
  });
  it("blocks on any undecided player, on either team", () => {
    for (const s of ["Questionable", "Doubtful", "Probable", "Day-To-Day", "Something New"]) {
      expect(final([inj("1", "ATL", s)])).toBe(false);
      expect(final([inj("1", "TB", s)])).toBe(false);
    }
  });
  it("ignores other games", () => expect(final([inj("1", "DAL", "Questionable")])).toBe(true));
  it("goes by a player's newest status", () => {
    const early = "2026-12-25T12:00Z";
    expect(final([inj("1", "ATL", "Questionable", early), inj("1", "ATL", "Active")])).toBe(true);
    expect(final([inj("1", "ATL", "Questionable"), inj("1", "ATL", "Active", early)])).toBe(false);
  });
  it("waits for the last hour, and stops at the start", () => {
    const clean = [inj("1", "ATL", "Out")];
    expect(final(clean, 61)).toBe(false);
    expect(final(clean, 60)).toBe(true);
    expect(final(clean, 0)).toBe(false);
  });
  it("blocks everything when the list is missing", () => expect(final([])).toBe(false));
});
