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
    expect(read("Tari Eason (thigh) ruled out Wednesday.")).toEqual({ name: "Tari Eason", out: true });
    expect(read("Gary Payton II (knee) listed out Wednesday.")).toEqual({ name: "Gary Payton II", out: true });
    expect(read("Alperen Sengun (hand) listed available to play Wednesday.")).toEqual({ name: "Alperen Sengun", out: false });
    expect(read("Nate Bittle (shin) available to play Wednesday")).toEqual({ name: "Nate Bittle", out: false });
    expect(read("Status alert: Joel Embiid (knee) will not play on Wednesday, per coach Nurse. (via @someone)")).toEqual({ name: "Joel Embiid", out: true });
    expect(read("Status alert: Joel Embiid will play tonight.")).toEqual({ name: "Joel Embiid", out: false });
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
    expect(statusIn("Tari Eason (thigh) ruled out Wednesday.", WED, teams)).toEqual({ id: "11", name: "Tari Eason", team: "HOU", out: true });
    expect(statusIn("Two Same ruled out Wednesday.", WED, teams)).toBeUndefined();
    expect(statusIn("Not Tari Eason ruled out Wednesday.", WED, teams)).toBeUndefined();
  });
  it("adds them to ESPN's list, newest wins", () => {
    const espn = (status: string, date: string): EspnInjury[] => [{ id: "e", status, date, athlete: { id: "11", displayName: "Tari Eason", team: { abbreviation: "HOU" } } }];
    const post = [{ id: "p", at: WED, status: { id: "11", name: "Tari Eason", team: "HOU", out: true } }];
    const now = new Date("2026-12-31T01:40:00Z");
    const status = (l: EspnInjury[], n = now) => newestEntries(addPosts(l, post, n)).map((i) => i.status);
    expect(status(espn("Questionable", "2026-12-30T20:00Z"))).toEqual(["Out"]);
    expect(status(espn("Active", "2026-12-31T01:38Z"))).toEqual(["Active"]);
    expect(status(espn("Questionable", "2026-12-30T20:00Z"), new Date("2026-12-31T20:00:00Z"))).toEqual(["Questionable"]); // yesterday's post
    expect(addPosts([], post, now)).toEqual([]);
  });
});
