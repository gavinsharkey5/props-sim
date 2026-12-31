import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { world } = vi.hoisted(() => ({ world: { espn: [] as [string, string, string][], posts: null as unknown[] | null, asked: [] as unknown[][] } }));
vi.mock("@/lib/archive/server", () => ({
  readJson: async () => null, writeJson: async () => {},
  listArchive: async () => [{ id: "f", sport: "NFL", name: "f", uploadedAt: "2027-01-02T15:00:00Z" }],
  getArchived: async () => ({ rows: [
    { playerId: "NFL-1", name: "Chase Brown", team: "CIN", pos: "RB", sds: {}, values: { rush_yds: 80, rec_yds: 25 } },
    { playerId: "NFL-2", name: "Samaje Perine", team: "CIN", pos: "RB", sds: {}, values: { rush_yds: 45, rec_yds: 8 } },
  ] }),
}));
vi.mock("@/lib/data/news", async (orig) => ({ ...(await orig<object>()), fetchInjuries: async (sport: string) => (sport === "NBA" ? [] : [["9", "Other", "Out"], ...world.espn].map(([id, displayName, status]) => ({ id, status, date: "2027-01-01T20:00Z", athlete: { id, displayName, team: { abbreviation: id === "9" ? "BUF" : "CIN" } } }))) }));
vi.mock("@/lib/data/underdog", () => ({ gameSoon: async (sport: string) => (sport === "NFL" ? { week: 17 } : null), underdogPosts: async (...a: unknown[]) => { world.asked.push(a); return world.posts; } }));
vi.mock("@/lib/paper/lineups", async (orig) => ({ ...(await orig<object>()), fetchLineups: async () => new Map() }));
vi.mock("@/lib/data/provider", () => ({ getProvider: () => {
  const team = (id: string, abbr: string) => ({ id, abbr, name: abbr, shortName: abbr, color: "#000" });
  return {
    getSlate: async () => ({ sport: "NFL", updatedAt: "", teams: { c: team("c", "CIN"), b: team("b", "BAL") }, players: { "NFL-2": { id: "NFL-2", sport: "NFL", name: "Samaje Perine", teamId: "c", pos: "RB" } },
      games: [{ id: "g", sport: "NFL", homeId: "c", awayId: "b", start: "2027-01-03T18:00:00Z", spread: 0, total: 45, status: "pregame" }], logs: { "NFL-2": [] }, dvp: { c: {}, b: {} }, allowed: { c: {}, b: {} } }),
    getOdds: async () => ({ updatedAt: "", props: [{ id: "x", playerId: "NFL-2", gameId: "g", market: "rush_yds", line: 24.5, alt: false, books: [{ book: "fanduel", line: 24.5, over: 100, under: -130 }] }] }),
  };
} }));
import { logBets } from "@/lib/paper/server";
import type { PaperBet } from "@/lib/paper/types";

const run = async () => { const bets: PaperBet[] = []; const r = await logBets(bets, new Date("2027-01-03T17:15:00Z")); return { bets: bets.map((b) => b.player), nfl: r.NFL }; };
const post = (out: boolean, week = 17) => [{ id: "p", at: "2027-01-03T16:35:00Z", text: "", teams: ["CIN"], status: [{ id: "1", name: "Chase Brown", team: "CIN", out, week }] }];
beforeEach(() => Object.assign(world, { espn: [], posts: null, asked: [] }));

it("bets on the backup when nobody is hurt", async () => expect((await run()).bets).toEqual(["Samaje Perine"]));
it("holds the backup when Underdog has the starter inactive before ESPN does", async () => {
  world.posts = post(true);
  const r = await run();
  expect(r.bets).toEqual([]);
  expect(r.nfl.underdog).toBe("1 out, 0 available");
  expect(world.asked).toEqual([["NFL", Date.parse("2027-01-03T17:15:00Z"), true, 12]]); // the NBA wasn't asked: no tip close
});
it("frees the game when Underdog has a questionable player active", async () => {
  world.espn = [["1", "Chase Brown", "Questionable"]];
  expect((await run()).bets).toEqual([]);
  world.posts = post(false);
  expect((await run()).bets).toEqual(["Samaje Perine"]);
});
it("ignores a post about another week", async () => {
  world.posts = post(true, 16);
  expect((await run()).bets).toEqual(["Samaje Perine"]);
});
