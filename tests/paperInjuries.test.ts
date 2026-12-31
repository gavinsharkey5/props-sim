import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { EspnInjury } from "@/lib/data/news";
import { injuriesFinal, isKeyPlayer, missingAhead, ruledOut, undecidedByTeam } from "@/lib/paper/injuries";
import { isMinor, noteUndecided, ruledInSince, usual } from "@/lib/paper/freshness";
import type { GameLog } from "@/lib/types";
import { fetchLineups, parseNba, parseRotowire, surpriseStarters, type FileRow } from "@/lib/paper/lineups";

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
  it("spots a starter still at bench minutes, and not a low-usage starter (DeAndre Jordan, 12/28)", () => {
    const nop = (pts: number, reb: number, ast: number): FileRow[] => [{ playerId: "j", name: "DeAndre Jordan", team: "NOP", values: { pts, reb, ast } }];
    expect(surpriseStarters(nop(2.27, 3.53, 0.6), "NOP", ["DeAndre Jordan"])).toEqual(["DeAndre Jordan"]); // 10 minutes
    expect(surpriseStarters(nop(3.87, 5.97, 1.0), "NOP", ["DeAndre Jordan"])).toEqual([]); // 17 minutes, after the update
  });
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

describe("NBA projections older than the injury news", () => {
  const tag = (status: string, date = "2026-12-28T22:00Z", id = "7"): EspnInjury => ({ id: `${id}${date}`, status, date, athlete: { id, displayName: "Joel Embiid", team: { abbreviation: "PHI" } } });
  const t = (hm: string) => `2026-12-28T${hm}:00.000Z`;
  const none = new Map(), five = new Map([["PHI", { confirmed: true, starters: ["Joel Embiid"] }]]);
  const seen = noteUndecided({}, [tag("Questionable")], none, new Date(t("23:45")));
  const file = (pts?: number): FileRow[] => (pts == null ? [] : [{ playerId: "NBA-7", name: "Joel Embiid", team: "PHI", values: { pts } }]);
  const stale = (list: EspnInjury[], uploaded: string, rows = file(), avg: number | null = 35, l: typeof five = none) => [...ruledInSince(seen, list, l, rows, t(uploaded), () => avg)];
  it("skips the team when he's ruled in after the upload", () => expect(stale([], "23:00")).toEqual([["PHI", ["Joel Embiid"]]]));
  it("counts it when he had reduced minutes in the file", () => expect(stale([], "23:00", file(18)).length).toBe(1));
  it("clears with a newer file, or one that already had him at his usual", () => {
    expect(stale([], "23:50")).toEqual([]);
    expect(stale([], "23:00", file(33))).toEqual([]);
  });
  it("goes by the time of the news when ESPN gives it", () => {
    expect(stale([tag("Active", t("23:10"))], "23:20")).toEqual([]);
    expect(stale([tag("Active", t("23:30"))], "23:20").length).toBe(1);
  });
  it("leaves out players who are out, still undecided, or barely play", () => {
    expect(stale([tag("Out")], "23:00")).toEqual([]);
    expect(stale([tag("Questionable")], "23:00")).toEqual([]);
    expect(stale([], "23:00", file(), 6)).toEqual([]);
  });
  it("treats a confirmed starter as in, even with a leftover tag", () => {
    expect(stale([tag("Questionable")], "23:00", file(), 35, five).length).toBe(1);
    expect(noteUndecided(seen, [tag("Questionable")], five, new Date(t("23:59")))["NBA-7"].at).toBe(t("23:45"));
  });
  it("forgets yesterday, and averages the last 10 games he played", () => {
    expect(noteUndecided(seen, [], none, new Date("2026-12-29T20:00:00Z"))).toEqual({});
    const g = (date: string, pts: number, minutes: number): GameLog => ({ date, season: 2027, oppId: "x", home: true, minutes, stats: { pts } });
    expect(usual([g("2026-12-01", 10, 30), g("2026-12-02", 20, 30), g("2026-12-03", 0, 0)])).toBe(15);
    expect(usual([])).toBeNull();
  });
});

describe("NBA bench players who can't hold up a game", () => {
  const rows = (v?: Record<string, number>, id: string | null = null): FileRow[] => (v ? [{ playerId: id, name: "Tyler Nickel", team: "NYK", values: v }] : []);
  const minor = (r: FileRow[], avg: number | null) => isMinor(r, "NBA-1", "Tyler Nickel", "NYK", avg);
  it("lets the game through when he isn't projected and usually does little (Tyler Nickel, 12/30)", () => {
    expect(minor(rows(), 4)).toBe(true);
    expect(minor(rows({ pts: 0, reb: 0, ast: 0 }), 4)).toBe(true);
  });
  it("still waits on a star the file left out", () => expect(minor(rows(), 35)).toBe(false));
  it("still waits on anyone the file projects, matched by id or by name", () => {
    expect(minor(rows({ pts: 3 }), 4)).toBe(false);
    expect(minor(rows({ pts: 3 }, "NBA-1"), 4)).toBe(false);
  });
  it("still waits when his usual isn't known", () => expect(minor(rows(), null)).toBe(false));
  it("drops only him from the undecided list", () => {
    const list = [inj("1", "NY", "Day-To-Day"), inj("2", "UTAH", "Questionable")];
    expect([...undecidedByTeam("NBA", list, undefined, new Set(["NBA-1"]))!.keys()]).toEqual(["UTA"]);
    expect(undecidedByTeam("NBA", [], undefined, new Set(["NBA-1"]))).toBeNull();
  });
});
