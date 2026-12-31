import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { EspnInjury } from "@/lib/data/news";
import { addInjuries, fetchBoard, parseNbaBoard, parseRotowireBoard, startersByTeam } from "@/lib/lineupBoard";

const li = (name: string, pos: string, status = "", cls = "") => `<li class="lineup__player is-pct-play-0${cls}" title="x">
  <div class="lineup__pos"  style="width:15px;" >${pos}</div><a title="${name}" href="/x">x</a>${status && `<span class="lineup__inj">${status}</span>`}</li>`;
const five = (n: string, st = "") => ["PG", "SG", "SF", "PF", "C"].map((p, i) => li(`${n} ${"ABCDE"[i]}`, p, i ? "" : st)).join("");
const list = (s: string, top: string, hurt = "") => `<ul class="lineup__list x"><li class="lineup__status ${s}"></li>${top}<li class="lineup__title is-middle">MAY NOT PLAY</li>${hurt}</ul>`;
const box = (time: string, a: string, h: string, la: string, lh: string) => `<div class="lineup__time">${time}</div><div class="lineup__box"><div class="lineup__abbr">${a}</div><div class="lineup__abbr">${h}</div>${la}${lh}</div>`;
const page = box("7:00 PM ET", "NOP", "DET", list("is-confirmed", five("Nop"), li("De&#39;Aaron X", "G", "Ques") + li("Gone Y", "C", "OFS", " hide is-ofs")), list("is-expected", five("Det", "Prob"), li("Cade Z", "G", "Out")))
  + box("10:30 PM ET", "GS", "LAL", list("is-expected", five("Gsw")), list("is-expected", ""));
const inj = (name: string, team: string, status: string, details?: EspnInjury["details"]): EspnInjury => ({ id: name, status, date: "2026-12-30T12:00Z", details, athlete: { id: name, displayName: name, team: { abbreviation: team }, position: { abbreviation: "F" } } });

describe("lineups page", () => {
  const games = parseRotowireBoard(page);
  it("reads times, teams, positions and who may not play", () => {
    expect(games.map((g) => [g.time, g.away.abbr, g.home.abbr])).toEqual([["7:00 PM ET", "NOP", "DET"], ["10:30 PM ET", "GSW", "LAL"]]);
    expect(games[0].away.confirmed).toBe(true);
    expect(games[0].away.starters.map((p) => p.pos)).toEqual(["PG", "SG", "SF", "PF", "C"]);
    expect(games[0].away.sidelined).toEqual([{ name: "De'Aaron X", pos: "G", status: "Questionable" }]);
    expect(games[0].home.confirmed).toBe(false);
    expect(games[0].home.starters[0].status).toBe("Probable");
    expect(games[1].home).toMatchObject({ confirmed: false, starters: [], sidelined: [] });
  });
  it("adds ESPN's injury, keeps RotoWire's status, and lists players RotoWire misses", () => {
    const out = addInjuries(games, [inj("De'Aaron X", "NO", "Day-To-Day", { side: "Left", type: "Ankle", detail: "Sprain" }), inj("Extra W", "NO", "Out"), inj("Nop A", "NO", "Day-To-Day"), inj("Det B", "DET", "Day-To-Day"), inj("Fine", "DET", "Active")]);
    expect(out[0].away.sidelined).toEqual([{ name: "De'Aaron X", pos: "G", status: "Questionable", injury: "L ankle sprain" }, { name: "Extra W", pos: "F", status: "Out" }]);
    expect(out[0].away.starters[0].status).toBeUndefined(); // confirmed: he's playing
    expect(out[0].home.starters[1].status).toBe("Day-To-Day");
    expect(out[0].home.sidelined.map((p) => p.name)).toEqual(["Cade Z"]);
  });
  it("gives the low projection warnings the same fives", () => {
    expect(startersByTeam(games).NOP).toEqual({ confirmed: true, starters: ["Nop A", "Nop B", "Nop C", "Nop D", "Nop E"] });
  });
  it("reads NBA.com's file", () => {
    const t = (a: string) => ({ teamAbbreviation: a, players: [..."ABCDE"].map((n) => ({ playerName: n, position: "C", lineupStatus: "Confirmed" })).concat({ playerName: "Bench", position: "", lineupStatus: "" }) });
    expect(parseNbaBoard({ games: [{ homeTeam: t("DEN"), awayTeam: t("MIN") }] })[0]).toMatchObject({ time: "", away: { abbr: "MIN", confirmed: true }, home: { abbr: "DEN" } });
  });
  it("falls back to NBA.com, and is null when nothing answers", async () => {
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      vi.stubGlobal("fetch", async (u: string) => (u.includes("stats.nba.com") ? Response.json({ games: [] }) : new Response("", { status: 403 })));
      expect(await fetchBoard("2026-12-30")).toEqual({ source: "NBA.com", games: [] });
      vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
      expect(await fetchBoard("2026-12-30")).toBeNull();
    } finally { vi.unstubAllGlobals(); quiet.mockRestore(); }
  });
});
