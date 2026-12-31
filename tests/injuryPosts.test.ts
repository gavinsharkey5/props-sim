import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: () => unknown) => f }));
import { statusIn, type RosterTeam } from "@/lib/data/underdog";
import { addPosts, readStatus } from "@/lib/injuryPosts";
import { newestEntries } from "@/lib/paper/injuries";
import type { EspnInjury } from "@/lib/data/news";

const WED = "2026-12-31T01:34:41Z"; // 8:34 PM ET Wednesday, already Thursday in UTC
const read = (t: string) => readStatus(t, WED);

describe("Underdog status posts", () => {
  it("reads clear ones, worded as they were on 12/30", () => {
    expect(read("Tari Eason (thigh) ruled out Wednesday.")).toEqual({ names: ["Tari Eason"], out: true });
    expect(read("Gary Payton II (knee) listed out Wednesday.")).toEqual({ names: ["Gary Payton II"], out: true });
    expect(read("Alperen Sengun (hand) listed available to play Wednesday.")).toEqual({ names: ["Alperen Sengun"], out: false });
    expect(read("Nate Bittle (shin) available to play Wednesday")).toEqual({ names: ["Nate Bittle"], out: false });
    expect(read("Status alert: Joel Embiid (knee) will not play on Wednesday, per coach Nurse. (via @someone)")).toEqual({ names: ["Joel Embiid"], out: true });
    expect(read("Status alert: Joel Embiid will play tonight.")).toEqual({ names: ["Joel Embiid"], out: false });
  });
  it("ignores anything unclear, or about another day", () => {
    for (const t of [
      "Status alert: Steven Adams active Wednesday but will only play in case of emergency, per coach Udoka. (via @ByVarunShankar)",
      "Status alert: Alperen Sengun (hand) a game-time decision Wednesday, per coach Udoka.", "Tari Eason (thigh) listed questionable Wednesday.",
      "Rui Hachimura (illness) ruled out for Thursday.", "Kyle Kuzma (oblique) listed out for Thursday.", "Joel Embiid (knee) expected to be available Wednesday.",
      "Status alert: Joel Embiid will play Wednesday, per coach Nurse, but on a minutes restriction.", "Lineup alert: Rockets will start Sheppard, Smart, Thompson, Smith Jr., Sengun on Wednesday.",
      "Key news to watch (status as of 4:30 ET) Questionable: Alperen Sengun Probable: Nic Claxton", "Joel Embiid (knee) will not return Wednesday.",
    ]) expect(read(t), t).toBeNull();
  });
  it("needs exactly one NBA player with that name", () => {
    const teams: RosterTeam[] = [{ abbr: "HOU", name: "Houston Rockets", players: ["Tari Eason", "Two Same"], ids: { "Tari Eason": "11", "Two Same": "12" } }, { abbr: "BOS", name: "Boston Celtics", players: ["Two Same"], ids: { "Two Same": "13" } }];
    expect(statusIn("Tari Eason (thigh) ruled out Wednesday.", WED, teams)).toEqual([{ id: "11", name: "Tari Eason", team: "HOU", out: true }]);
    expect(statusIn("Two Same ruled out Wednesday.", WED, teams)).toEqual([]);
    expect(statusIn("Not Tari Eason ruled out Wednesday.", WED, teams)).toEqual([]);
  });
  it("adds them to ESPN's list, newest wins", () => {
    const espn = (status: string, date: string): EspnInjury[] => [{ id: "e", status, date, athlete: { id: "11", displayName: "Tari Eason", team: { abbreviation: "HOU" } } }];
    const post = [{ id: "p", at: WED, status: [{ id: "11", name: "Tari Eason", team: "HOU", out: true }] }];
    const now = new Date("2026-12-31T01:40:00Z");
    const status = (l: EspnInjury[], n = now) => newestEntries(addPosts(l, post, n)).map((i) => i.status);
    expect(status(espn("Questionable", "2026-12-30T20:00Z"))).toEqual(["Out"]);
    expect(status(espn("Active", "2026-12-31T01:38Z"))).toEqual(["Active"]);
    expect(status(espn("Questionable", "2026-12-30T20:00Z"), new Date("2026-12-31T20:00:00Z"))).toEqual(["Questionable"]); // yesterday's post
    expect(addPosts([], post, now)).toEqual([]);
  });
  it("reads NFL posts by week, worded as they were in weeks 15 and 16", () => {
    const wk = (t: string) => readStatus(t, "2026-12-20T16:40:00Z");
    for (const t of ["Darren Waller (knee) inactive for Week 15.", "TreVeyon Henderson (illness) downgraded to out for Week 15.", "Quinshon Judkins (concussion) ruled out for Week 15.", "Trevor Lawrence (concussion) ruled out Week 15."]) expect(wk(t), t).toMatchObject({ out: true, week: 15 });
    for (const t of ["Samaje Perine (hip) active for Week 15.", "DeMario Douglas (ankle, hip) active for Week 15.", "Schefter: Tommy DeVito (chest) will play Week 15.", "Joe Burrow (ribs) will play Week 15."]) expect(wk(t), t).toMatchObject({ out: false, week: 15 });
    expect(wk("Sione Vaki (concussion), Isiah Pacheco (ankle) listed out for Week 15.")).toEqual({ names: ["Sione Vaki", "Isiah Pacheco"], out: true, week: 15 });
    expect(wk("Schefter: Tommy DeVito (chest), Rhamondre Stevenson (knee) will play Week 16.")).toEqual({ names: ["Tommy DeVito", "Rhamondre Stevenson"], out: false, week: 16 });
    for (const t of ["Status alert: Chase Brown (ankle) questionable to return Sunday.", "Rap: Chase Brown (ankle) expected to play Week 17. Brown was inactive in Week 16.", "Ollie Gordon (ankle) listed questionable for Week 15.", "Denzel Boston (quad) cleared concussion protocol but remains questionable for Week 15.",
      "Kubiak: Brock Bowers (ankle) will play more snaps in Week 15, via @ryanmcfadden_.", "Buccaneers statement on Bucky Irving being ruled out for Week 15:", "Jahmyr Gibbs (hip) not listed on injury report for Week 17.", "Mike Evans (Achilles), Deebo Samuel (shoulder) won't practice Wednesday.", "Zach Charbonnet (concussion) will practice Wednesday."]) expect(wk(t), t).toBeNull();
  });
  it("counts an NFL post only for its own week, and picks the player with props when two share a name", () => {
    const teams: RosterTeam[] = [{ abbr: "PHI", name: "Philadelphia Eagles", players: ["DeVonta Smith"], ids: { "DeVonta Smith": "1" }, pos: { "DeVonta Smith": "WR" } }, { abbr: "CAR", name: "Carolina Panthers", players: ["Devonta Smith"], ids: { "Devonta Smith": "2" }, pos: { "Devonta Smith": "CB" } }];
    const at = "2027-01-03T19:55:00Z", status = statusIn("DeVonta Smith (calf) inactive for Week 17.", at, teams);
    expect(status).toEqual([{ id: "1", name: "DeVonta Smith", team: "PHI", out: true, week: 17 }]);
    const espn: EspnInjury[] = [{ id: "e", status: "Questionable", date: "2027-01-01T20:00Z", athlete: { id: "1", displayName: "DeVonta Smith", team: { abbreviation: "PHI" } } }];
    const got = (week?: number) => newestEntries(addPosts(espn, [{ id: "p", at, status }], new Date("2027-01-03T20:30:00Z"), week)).map((i) => i.status);
    expect([got(17), got(18), got(undefined)]).toEqual([["Out"], ["Questionable"], ["Questionable"]]);
  });
  it("never gets stuck on an odd post", () => {
    const start = performance.now();
    for (const t of ["Aa, ".repeat(69), "a b, c d and e (f) ".repeat(14), "Bob Smith (knee), ".repeat(15), "is listed officially ".repeat(13), "(".repeat(280), "x ".repeat(5000)]) expect(readStatus(t, WED)).toBeNull();
    expect(performance.now() - start).toBeLessThan(500);
  });
});
