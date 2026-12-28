import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { EspnInjury } from "@/lib/data/news";
import { injuriesFinal, isKeyPlayer, staleByTeam, undecidedByTeam } from "@/lib/paper/injuries";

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

describe("projections that still count on a scratched player", () => {
  const proj = { "NFL-1": { values: { rush_yds: 72, rec_yds: 12 } }, "NFL-2": { values: { rush_yds: 4 } } };
  it("blocks his team until new projections leave him out", () => {
    expect([...staleByTeam("NFL", [inj("1", "CIN", "Out")], proj)]).toEqual([["CIN", ["P1"]]]);
    expect(staleByTeam("NFL", [inj("1", "CIN", "Out")], { "NFL-2": proj["NFL-2"] }).size).toBe(0);
  });
  it("ignores small roles and players who are active", () => {
    expect(staleByTeam("NFL", [inj("2", "CIN", "Out"), inj("1", "CIN", "Active")], proj).size).toBe(0);
  });
  it("works the same for NBA", () => {
    const nba = { "NBA-1": { values: { pts: 20, reb: 5, ast: 5 } } };
    expect([...staleByTeam("NBA", [inj("1", "DAL", "Out")], nba).keys()]).toEqual(["DAL"]);
    expect([...undecidedByTeam("NBA", [inj("1", "SA", "Day-To-Day")])!.keys()]).toEqual(["SAS"]);
    expect(isKeyPlayer("NBA", { pts: 5, reb: 2, ast: 1 })).toBe(false);
  });
});
