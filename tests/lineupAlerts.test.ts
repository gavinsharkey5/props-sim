import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: () => unknown) => f }));
import { fiveIn, type RosterTeam } from "@/lib/data/underdog";
import { confirmFromPosts, readFive, saidIs } from "@/lib/lineupAlerts";
import type { LineupGame, LineupPlayer } from "@/lib/lineupBoard";

const HOU: RosterTeam = { abbr: "HOU", name: "Houston Rockets", players: ["Reed Sheppard", "Marcus Smart", "Amen Thompson", "Jabari Smith Jr.", "Alperen Sengun", "Kevin Durant", "Steven Adams"] };
const teams: RosterTeam[] = [HOU, { abbr: "PHI", name: "Philadelphia 76ers", players: ["Tyrese Maxey"] }, { abbr: "NYK", name: "New York Knicks", players: [] }];
const NOW = Date.parse("2026-12-31T02:40:00Z"); // 9:40 PM ET Wednesday
const p = (name: string, pos: string, status?: string): LineupPlayer => ({ name, pos, ...(status && { status }) });
const game = (starters: LineupPlayer[], confirmed = false, sidelined: LineupPlayer[] = []): LineupGame[] => [{ time: "", away: { abbr: "HOU", confirmed, starters, sidelined }, home: { abbr: "GSW", confirmed: false, starters: [], sidelined: [] } }];
const usual = [p("Reed Sheppard", "PG"), p("Amen Thompson", "SG"), p("Kevin Durant", "SF", "Questionable"), p("Jabari Smith", "PF"), p("Alperen Sengun", "C", "Questionable")];
const post = (text: string, from = teams) => ({ at: "2026-12-31T02:32:54Z", five: fiveIn(text, from) });
const SAYS = "Lineup alert: Rockets will start Sheppard, Smart, Thompson, Smith Jr., Sengun on Wednesday.";

describe("Underdog lineup posts confirm a team", () => {
  it("reads every way tonight's posts were worded", () => {
    expect(readFive(SAYS)).toEqual({ names: ["Sheppard", "Smart", "Thompson", "Smith Jr.", "Sengun"], day: "Wednesday" });
    expect(readFive("Lineup alert: Knicks list starters as Brunson, Bridges, Hart, Anunoby, Towns on Wednesday.")!.names).toHaveLength(5);
    expect(readFive("Lineup alert: Raptors will start Shead, Walter, Barrett, Murray-Boyles, Poeltl on Wednesday.")!.names[3]).toBe("Murray-Boyles");
    for (const no of ["Lineup alert: Bub Carrington starts second half ahead of Tre Johnson on Wednesday.", "Lineup alert: Rockets will start Smart on Wednesday.", "Status alert: Alperen Sengun (hand) a game-time decision Wednesday, per coach Udoka."]) expect(readFive(no)).toBeNull();
    expect(fiveIn("Lineup alert: Sixers will start Maxey, Edgecombe, Brown, Barlow, Bona on Wednesday.", teams)!.team).toBe("PHI");
  });
  it("matches last names, suffixes and initials", () => {
    expect(saidIs("Smith Jr.", "Jabari Smith")).toBe(true);
    expect(saidIs("J. Smith", "Jabari Smith Jr.")).toBe(true);
    expect(saidIs("A. Smith", "Jabari Smith Jr.")).toBe(false);
    expect(saidIs("Smith", "Dru Smithson")).toBe(false);
  });
  it("stays pending until the post, then confirms with the posted five", () => {
    expect(confirmFromPosts(game(usual), [], NOW)[0].away.confirmed).toBe(false);
    const t = confirmFromPosts(game(usual, false, [p("Marcus Smart", "G", "Questionable")]), [post(SAYS)], NOW)[0].away;
    expect(t).toMatchObject({ confirmed: true, confirmedBy: "Underdog" });
    expect(t.starters).toEqual([p("Reed Sheppard", "PG"), p("Amen Thompson", "SG"), p("Marcus Smart", "SF"), p("Jabari Smith", "PF"), p("Alperen Sengun", "C")]);
    expect(t.sidelined).toEqual([p("Kevin Durant", "SF", "Questionable")]); // was expected to start, so he stays in view
  });
  it("ignores another day's post, and leaves RotoWire's confirmed five alone", () => {
    expect(confirmFromPosts(game(usual), [post(SAYS.replace("Wednesday", "Thursday"))], NOW)[0].away.confirmed).toBe(false);
    expect(confirmFromPosts(game(usual, true), [post(SAYS)], NOW)[0].away).toEqual(game(usual, true)[0].away);
  });
  it("stays pending when a name could be two players or nobody", () => {
    const twins = [{ ...HOU, players: [...HOU.players, "Jalen Smart"] }];
    expect(confirmFromPosts(game(usual), [post(SAYS, twins)], NOW)[0].away.confirmed).toBe(false);
    expect(confirmFromPosts(game(usual), [post(SAYS.replace("Smart", "Nobody"))], NOW)[0].away.confirmed).toBe(false);
  });
  it("works before any expected five is posted", () => {
    expect(confirmFromPosts(game([]), [post(SAYS)], NOW)[0].away.starters.map((x) => x.name)).toEqual(["Reed Sheppard", "Marcus Smart", "Amen Thompson", "Jabari Smith Jr.", "Alperen Sengun"]);
  });
});
