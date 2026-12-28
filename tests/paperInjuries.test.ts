import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { EspnInjury } from "@/lib/data/news";
import { injuriesFinal, isKeyPlayer, missingAhead, ruledOut, surpriseStarters, undecidedByTeam, type FileRow } from "@/lib/paper/injuries";
import { fetchLineups, parseNba, parseRotowire } from "@/lib/paper/lineups";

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

const row = (name: string, team: string, pos: string, yds: number): FileRow => ({ playerId: name, name, team, pos, values: pos === "QB" ? { pass_yds: yds } : { rush_yds: yds } });
const NFL = [
  row("Brown", "CIN", "RB", 72), row("Perine", "CIN", "RB", 18), row("Chase", "CIN", "WR", 95), row("Higgins", "CIN", "WR", 70), row("Iosivas", "CIN", "WR", 25), row("Tinsley", "CIN", "WR", 16),
  row("Javonte", "DAL", "RB", 80), row("Corbin", "DAL", "RB", 16), row("Ferguson", "DAL", "TE", 45), row("SpannFord", "DAL", "TE", 8),
  row("Love", "ARI", "RB", 75), row("Allgeier", "ARI", "RB", 30), row("Knight", "ARI", "RB", 5),
  row("Gordon", "MIA", "RB", 60), row("Tolbert", "MIA", "WR", 20), row("Willis", "HOU", "QB", 200), row("Marks", "HOU", "RB", 77),
];
const hit = (player: string, team: string, ...out: string[]) => missingAhead("NFL", NFL, player, team, (id) => out.includes(id)).map((r) => r.name);

describe("NFL late scratches: a starter ahead of him at his own position", () => {
  it("counts the backups", () => {
    expect(hit("Perine", "CIN", "Brown")).toEqual(["Brown"]);
    expect(hit("Allgeier", "ARI", "Love")).toEqual(["Love"]);
    expect(hit("Knight", "ARI", "Love")).toEqual(["Love"]);
    expect(hit("SpannFord", "DAL", "Ferguson")).toEqual(["Ferguson"]);
  });
  it("counts a second receiver when the first is out", () => expect(hit("Higgins", "CIN", "Chase")).toEqual(["Chase"]));
  it("ignores a backup being out", () => {
    expect(hit("Javonte", "DAL", "Corbin")).toEqual([]);
    expect(hit("Knight", "ARI", "Allgeier")).toEqual([]);
    expect(hit("Chase", "CIN", "Tinsley")).toEqual([]);
  });
  it("ignores other positions", () => {
    expect(hit("Gordon", "MIA", "Tolbert")).toEqual([]);
    expect(hit("Marks", "HOU", "Willis")).toEqual([]);
  });
  it("clears once new projections leave him out", () => expect(missingAhead("NFL", NFL.filter((r) => r.name !== "Brown"), "Perine", "CIN", (id) => id === "Brown")).toEqual([]));
  it("reads who is out from the injury list", () => {
    expect([...ruledOut("NFL", [inj("1", "CIN", "Out"), inj("2", "CIN", "Active"), inj("3", "CIN", "Questionable")])]).toEqual(["NFL-1"]);
  });
});

describe("NBA lineups", () => {
  const nba: FileRow[] = [
    { playerId: "a", name: "Tyrese Maxey", team: "PHI", values: { pts: 26, reb: 4, ast: 6 } }, { playerId: "b", name: "Paul Jones Jr.", team: "PHI", values: { pts: 9, reb: 4, ast: 1 } },
    { playerId: "c", name: "Deep Bench", team: "PHI", values: { pts: 2, reb: 1 } },
  ];
  const team = (abbr: string, status: string) => ({ teamAbbreviation: abbr, players: [...["P1", "Nikola Jokić", "C", "D", "E"].map((playerName) => ({ playerName, position: "C", lineupStatus: status })), { playerName: "Bench", position: "", lineupStatus: status }] });
  it("counts any teammate with a real role", () => {
    expect(missingAhead("NBA", nba, "a", "PHI", (id) => id !== "a").map((r) => r.name)).toEqual(["Paul Jones Jr."]);
    expect(isKeyPlayer("NBA", { pts: 5, reb: 2, ast: 1 })).toBe(false);
  });
  it("spots a starter the file barely has", () => expect(surpriseStarters(nba, "PHI", ["Tyrese Maxey", "Paul Jones", "Joel Embiid", "Deep Bench"])).toEqual(["Joel Embiid", "Deep Bench"]));
  it("reads NBA.com, and is confirmed only when it says so", () => {
    const l = parseNba({ games: [{ homeTeam: team("NOP", "Expected"), awayTeam: team("GSW", "Confirmed") }] });
    expect(l.get("NOP")!.confirmed).toBe(false);
    expect(l.get("GSW")).toEqual({ confirmed: true, starters: ["P1", "Nikola Jokić", "C", "D", "E"] });
  });
  it("lets a confirmed starter play through a leftover injury tag", () => {
    const l = (s: string) => parseNba({ games: [{ homeTeam: team("SAS", s), awayTeam: team("DEN", s) }] });
    expect(undecidedByTeam("NBA", [inj("1", "SA", "Day-To-Day")], l("Confirmed"))!.size).toBe(0);
    expect([...undecidedByTeam("NBA", [inj("1", "SA", "Day-To-Day")], l("Expected"))!.keys()]).toEqual(["SAS"]);
    expect([...undecidedByTeam("NBA", [{ ...inj("9", "SA", "Day-To-Day"), athlete: { id: "9", displayName: "Someone Else", team: { abbreviation: "SA" } } }], l("Confirmed"))!.keys()]).toEqual(["SAS"]);
  });
  it("reads RotoWire", () => {
    const li = (n: string) => `<li class="lineup__player is-pct-play-100"><div>C</div><a title="${n}" href="/x">x</a></li>`;
    const list = (side: string, s: string) => `<ul class="lineup__list ${side}"><li class="lineup__status ${s}"></li>${["A", "B", "C", "D", "O&#39;Neal", "Hurt"].map(li).join("")}</ul>`;
    const l = parseRotowire(`<div class="lineup__box"><div class="lineup__abbr">NOP</div><div class="lineup__abbr">TOR</div>${list("is-visit", "is-confirmed")}${list("is-home", "is-expected")}</div>`);
    expect(l.get("NOP")).toEqual({ confirmed: true, starters: ["A", "B", "C", "D", "O'Neal"] });
    expect(l.get("TOR")!.confirmed).toBe(false);
  });
  it("asks RotoWire first and NBA.com only when that fails", async () => {
    const page = `<div class="lineup__box"><div class="lineup__abbr">NOP</div><div class="lineup__abbr">TOR</div><ul class="lineup__list"></ul><ul class="lineup__list"></ul></div>`;
    const asked: string[] = [];
    const serve = (roto: () => Response) => vi.stubGlobal("fetch", async (u: string) => { asked.push(new URL(u).host); return u.includes("rotowire") ? roto() : Response.json({ games: [{ homeTeam: team("DEN", "Confirmed"), awayTeam: team("MIN", "Confirmed") }] }); });
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      serve(() => new Response(page));
      expect([...(await fetchLineups("2026-12-28")).keys()]).toEqual(["NOP", "TOR"]);
      expect(asked).toEqual(["www.rotowire.com"]);
      for (const bad of [() => new Response("", { status: 403 }), () => new Response("<html></html>")]) {
        serve(bad);
        expect((await fetchLineups("2026-12-28")).get("DEN")!.confirmed).toBe(true);
      }
    } finally { vi.unstubAllGlobals(); quiet.mockRestore(); }
  });
});
