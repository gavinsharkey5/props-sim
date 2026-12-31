import { describe, expect, it } from "vitest";
import { BY_HAND, buildRows, linkSets, parseCsvText, autoMap, relinkRows, resolveSet } from "@/lib/projections";
import type { ProjectionRow, ProjectionSet } from "@/store/app";
import type { Player, Sport, Team } from "@/lib/types";

const team = (id: string, abbr: string, name: string) => ({ id, abbr, name } as Team);
const player = (id: string, name: string, teamId: string, sport: Sport = "NBA") => ({ id, sport, name, teamId, pos: "SF" } as Player);
const teams = { "NBA-CHA": team("NBA-CHA", "CHA", "Charlotte Hornets"), "NBA-SAS": team("NBA-SAS", "SAS", "San Antonio Spurs") };
const wemby = player("NBA-1", "Victor Wembanyama", "NBA-SAS"), salaun = player("NBA-5211176", "Tidjane Salaun", "NBA-CHA");
const row = (name: string, t: string, o: Partial<ProjectionRow> = {}): ProjectionRow => ({ playerId: null, matchScore: 0.69, name, team: t, values: { pts: 4.53, reb: 3.17 }, sds: {}, ...o });

describe("players whose odds come after the upload", () => {
  // Tidjane Salaun, 12/31/2026: in the 12:49 file, but his odds weren't up yet
  const csv = "id,name,first_name,last_name,position,team,points,rebounds\n439736,Tidjane Salaün,Tidjane,Salaün,F,CHA,4.53,3.17\n417211,Victor Wembanyama,Victor,Wembanyama,F-C,SAS,27.2,11.13";
  const parsed = parseCsvText(csv);
  const rows = buildRows(parsed, autoMap(parsed.columns, "NBA"), "NBA", [wemby], teams, {});
  const set: ProjectionSet = { id: "a", name: "a", sport: "NBA", createdAt: "2026-12-31T17:49:27Z", rows };

  it("get their projection once they have odds, and the saved file doesn't change", () => {
    expect(resolveSet("a", [set])["NBA-5211176"]).toBeUndefined();
    const linked = linkSets([set], "NBA", { players: { a: wemby, b: salaun }, teams }, {});
    expect(resolveSet("a", linked)["NBA-5211176"].values).toMatchObject({ pts: 4.53, reb: 3.17 });
    expect(resolveSet("a", linked)["NBA-1"].values.pts).toBe(27.2);
    expect(set.rows.find((r) => /Sala/.test(r.name))!.playerId).toBeNull();
  });
  it("leaves the list alone when there is nobody new", () => {
    expect(relinkRows(rows, "NBA", [wemby], teams, {})).toBe(rows);
    expect(linkSets([set], "NFL", { players: { b: salaun }, teams }, {})[0]).toBe(set);
    expect(linkSets([set], "NBA", undefined, {})[0]).toBe(set);
  });
});

describe("late links are careful", () => {
  it("never moves a player who already has a row", () => {
    const rows = [row("Tidjane Salaun", "CHA", { playerId: salaun.id, matchScore: 1 }), row("Tidjane Salaün", "CHA")];
    expect(relinkRows(rows, "NBA", [salaun], teams, {})).toBe(rows);
  });
  it("respects a row left without a match by hand", () => {
    const rows = [row("Tidjane Salaun", "CHA", { matchScore: BY_HAND })];
    expect(relinkRows(rows, "NBA", [salaun], teams, {})).toBe(rows);
  });
  it("doesn't link a similar name on another team", () => {
    const rows = [row("Tidjane Salaunn", "SAS")];
    expect(relinkRows(rows, "NBA", [salaun], teams, {})).toBe(rows);
  });
  it("gives a player to the closest of two rows", () => {
    const rows = [row("Tidjani Salaun", "CHA"), row("Tidjane Salaun", "CHA")];
    expect(relinkRows(rows, "NBA", [salaun], teams, {}).map((r) => r.playerId)).toEqual([null, salaun.id]);
  });
  it("links an away player who isn't on ESPN's roster, listed under the home team", () => {
    const x = player("NBA-x-new-guy", "New Guy", "NBA-CHA");
    expect(relinkRows([row("New Guy", "SAS")], "NBA", [x], teams, {})[0].playerId).toBe(x.id);
  });
  it("doesn't link a college player with the same name at another school", () => {
    const cfb = { "CFB-TEX": team("CFB-TEX", "TEX", "Texas Longhorns") };
    const p = player("CFB-1", "Josh Williams", "CFB-TEX", "CFB");
    const other = [row("Josh Williams", "LSU")];
    expect(relinkRows(other, "CFB", [p], cfb, {})).toBe(other);
    expect(relinkRows([row("Josh Williams", "TEX")], "CFB", [p], cfb, {})[0].playerId).toBe(p.id);
  });
});
