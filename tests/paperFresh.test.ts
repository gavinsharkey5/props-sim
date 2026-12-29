import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { files, world } = vi.hoisted(() => ({ files: new Map<string, unknown>(), world: { uploadedAt: "", star: 0, questionable: false, confirmed: false, alts: false } }));
vi.mock("@/lib/archive/server", () => ({
  readJson: async (p: string) => files.get(p) ?? null,
  writeJson: async (p: string, d: unknown) => void files.set(p, d),
  listArchive: async () => [{ id: "f", sport: "NBA", name: "f", uploadedAt: world.uploadedAt }],
  getArchived: async () => ({ rows: [
    { playerId: "NBA-1", name: "Joel Embiid", team: "PHI", sds: {}, values: { pts: world.star } },
    { playerId: "NBA-2", name: "Role Player", team: "PHI", sds: {}, values: { pts: 20, reb: 12, ast: 3 } },
  ] }),
}));
vi.mock("@/lib/data/news", async (orig) => ({ ...(await orig<object>()), fetchInjuries: async () => [
  { id: "9", status: "Out", date: "2026-12-28T12:00Z", athlete: { id: "9", displayName: "Other", team: { abbreviation: "BOS" } } },
  ...(world.questionable ? [{ id: "1", status: "Questionable", date: "2026-12-28T12:00Z", athlete: { id: "1", displayName: "Joel Embiid", team: { abbreviation: "PHI" } } }] : []),
] }));
vi.mock("@/lib/paper/lineups", async (orig) => ({ ...(await orig<object>()), fetchLineups: async () => new Map(["PHI", "LAC"].map((t) => [t, { confirmed: world.confirmed, starters: t === "PHI" ? ["Role Player"] : [] }])) }));
vi.mock("@/lib/data/provider", () => ({ getProvider: () => {
  const team = (id: string, abbr: string) => ({ id, abbr, name: abbr, shortName: abbr, color: "#000" });
  const player = (id: string, name: string) => ({ id, sport: "NBA", name, teamId: "p", pos: "C" });
  const log = (n: number) => Array.from({ length: 10 }, (_, i) => ({ date: `2026-12-${10 + i}`, season: 2027, oppId: "l", home: true, minutes: 30, stats: { pts: n, reb: 6, ast: 3 } }));
  return {
    getSlate: async () => ({ sport: "NBA", updatedAt: "", teams: { p: team("p", "PHI"), l: team("l", "LAC") }, players: { "NBA-1": player("NBA-1", "Joel Embiid"), "NBA-2": player("NBA-2", "Role Player") },
      games: [{ id: "g", sport: "NBA", homeId: "p", awayId: "l", start: "2026-12-29T00:30:00Z", spread: 0, total: 225, status: "pregame" }], logs: { "NBA-1": log(26), "NBA-2": log(8) }, dvp: { p: {}, l: {} }, allowed: { p: {}, l: {} } }),
    getOdds: async () => ({ updatedAt: "", props: [{ id: "x", playerId: "NBA-2", gameId: "g", market: "dd", line: 0.5, alt: false, books: [{ book: "fanduel", line: 0.5, over: 300, under: -450 }] }, ...(world.alts ? [
      { id: "m", playerId: "NBA-2", gameId: "g", market: "reb", line: 11.5, alt: false, books: [{ book: "fanduel", line: 11.5, over: -110, under: -110 }] },
      { id: "a", playerId: "NBA-2", gameId: "g", market: "reb", line: 14.5, alt: true, books: [{ book: "fanduel", line: 14.5, over: 2000, under: null }] },
      { id: "b", playerId: "NBA-2", gameId: "g", market: "reb", line: 15.5, alt: true, books: [{ book: "fanduel", line: 15.5, over: 5000, under: null }] },
    ] : [])] }),
  };
} }));
import { logBets } from "@/lib/paper/server";
import type { PaperBet } from "@/lib/paper/types";

const at = (hm: string) => new Date(`2026-12-${hm < "12" ? 29 : 28}T${hm}:00Z`);
const run = async (hm: string, w: Partial<typeof world>) => { Object.assign(world, w); const bets: PaperBet[] = []; const r = await logBets(bets, at(hm)); return { bets: bets.map((b) => b.player), nba: r.NBA }; };

describe("a night with a questionable star, 7:30 PM tip", () => {
  beforeEach(() => files.clear());
  it("holds the role player until a file newer than the news", async () => {
    // 6:45 PM: star questionable, file has him at nothing
    expect((await run("23:45", { uploadedAt: at("23:00").toISOString(), star: 0, questionable: true, confirmed: false })).bets).toEqual([]);
    // 7:00 PM: ruled in and lineups confirmed, still the old file
    const old = await run("00:00", { questionable: false, confirmed: true });
    expect(old.nba.note).toBeUndefined();
    expect(old.bets).toEqual([]);
    expect(old.nba.outdated).toEqual({ PHI: ["Joel Embiid"] });
    // 7:05 PM: new file
    const fresh = await run("00:06", { uploadedAt: at("00:05").toISOString(), star: 24 });
    expect(fresh.nba.outdated).toEqual({});
    expect(fresh.bets).toEqual(["Role Player"]);
  });
  it("bets as usual when nobody was questionable", async () => expect((await run("00:00", { uploadedAt: at("23:00").toISOString(), questionable: false, confirmed: true })).bets).toEqual(["Role Player"]));
  it("waits for lineups", async () => expect((await run("00:00", { uploadedAt: at("23:00").toISOString(), questionable: false, confirmed: false })).bets).toEqual([]));
});

it("logs alt lines up to +2000 and skips longer ones", async () => {
  files.clear();
  Object.assign(world, { uploadedAt: at("23:00").toISOString(), questionable: false, confirmed: true, alts: true });
  const bets: PaperBet[] = [];
  await logBets(bets, at("00:00"));
  expect(bets.find((b) => b.kind === "alt")).toMatchObject({ market: "reb", line: 14.5, side: "over", odds: 2000, close: { odds: 2000 } });
  world.alts = false;
});
