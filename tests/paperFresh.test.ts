import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { files, world } = vi.hoisted(() => ({ files: new Map<string, unknown>(), world: { uploadedAt: "", star: 0, questionable: false, confirmed: false, alts: false, mainOver: -110, extra: [] as unknown[], posts: null as unknown[] | null } }));
vi.mock("@/lib/archive/server", () => ({
  readJson: async (p: string) => files.get(p) ?? null,
  writeJson: async (p: string, d: unknown) => void files.set(p, d),
  listArchive: async () => [{ id: "f", sport: "NBA", name: "f", uploadedAt: world.uploadedAt }],
  getArchived: async () => ({ rows: [
    { playerId: "NBA-1", name: "Joel Embiid", team: "PHI", sds: {}, values: { pts: world.star } },
    { playerId: "NBA-2", name: "Role Player", team: "PHI", sds: {}, values: { pts: 20, reb: 12, ast: 3, stl: 1.4 } },
  ] }),
}));
vi.mock("@/lib/data/news", async (orig) => ({ ...(await orig<object>()), fetchInjuries: async () => [
  { id: "9", status: "Out", date: "2026-12-28T12:00Z", athlete: { id: "9", displayName: "Other", team: { abbreviation: "BOS" } } },
  ...(world.questionable ? [{ id: "1", status: "Questionable", date: "2026-12-28T12:00Z", athlete: { id: "1", displayName: "Joel Embiid", team: { abbreviation: "PHI" } } }] : []),
] }));
vi.mock("@/lib/data/underdog", () => ({ gameSoon: async () => ({}), underdogPosts: async () => world.posts }));
vi.mock("@/lib/paper/lineups", async (orig) => ({ ...(await orig<object>()), fetchLineups: async () => new Map(["PHI", "LAC"].map((t) => [t, { confirmed: world.confirmed, starters: t === "PHI" ? ["Role Player"] : [] }])) }));
vi.mock("@/lib/data/provider", () => ({ getProvider: () => {
  const team = (id: string, abbr: string) => ({ id, abbr, name: abbr, shortName: abbr, color: "#000" });
  const player = (id: string, name: string) => ({ id, sport: "NBA", name, teamId: "p", pos: "C" });
  const log = (n: number) => Array.from({ length: 10 }, (_, i) => ({ date: `2026-12-${10 + i}`, season: 2027, oppId: "l", home: true, minutes: 30, stats: { pts: n, reb: 6, ast: 3 } }));
  return {
    getSlate: async () => ({ sport: "NBA", updatedAt: "", teams: { p: team("p", "PHI"), l: team("l", "LAC") }, players: { "NBA-1": player("NBA-1", "Joel Embiid"), "NBA-2": player("NBA-2", "Role Player") },
      games: [{ id: "g", sport: "NBA", homeId: "p", awayId: "l", start: "2026-12-29T00:30:00Z", spread: 0, total: 225, status: "pregame" }], logs: { "NBA-1": log(26), "NBA-2": log(8) }, dvp: { p: {}, l: {} }, allowed: { p: {}, l: {} } }),
    getOdds: async () => ({ updatedAt: "", props: [{ id: "x", playerId: "NBA-2", gameId: "g", market: "dd", line: 0.5, alt: false, books: [{ book: "fanduel", line: 0.5, over: 300, under: -450 }] }, ...(world.alts ? [
      { id: "m", playerId: "NBA-2", gameId: "g", market: "reb", line: 11.5, alt: false, books: [{ book: "fanduel", line: 11.5, over: world.mainOver, under: -400 }] },
      { id: "q", playerId: "NBA-2", gameId: "g", market: "q1pts", line: 0.5, alt: false, books: [{ book: "fanduel", line: 0.5, over: 300, under: 300 }] },
      { id: "a", playerId: "NBA-2", gameId: "g", market: "reb", line: 14.5, alt: true, books: [{ book: "fanduel", line: 14.5, over: 2000, under: null }] },
      { id: "b", playerId: "NBA-2", gameId: "g", market: "reb", line: 15.5, alt: true, books: [{ book: "fanduel", line: 15.5, over: 5000, under: null }] },
    ] : []), ...world.extra] }),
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
  it("Underdog rules the star out before ESPN does: no bets until a file without him", async () => {
    const posts = [{ id: "p", at: at("23:50").toISOString(), text: "", teams: ["PHI"], status: [{ id: "1", name: "Joel Embiid", team: "PHI", out: true }] }];
    const old = await run("00:00", { uploadedAt: at("23:00").toISOString(), star: 24, questionable: false, confirmed: true, posts });
    expect(old.bets).toEqual([]);
    expect(old.nba.underdog).toBe("1 out, 0 available");
    expect((await run("00:06", { uploadedAt: at("00:05").toISOString(), star: 0 })).bets).toEqual(["Role Player"]);
    world.posts = null;
  });
  it("Underdog rules him in while ESPN still says questionable: he stops holding the game up", async () => {
    const w = { uploadedAt: at("23:55").toISOString(), star: 24, questionable: true, confirmed: true };
    expect((await run("00:00", w)).bets).toEqual([]);
    const posts = [{ id: "p", at: at("23:50").toISOString(), text: "", teams: ["PHI"], status: [{ id: "1", name: "Joel Embiid", team: "PHI", out: false }] }];
    expect((await run("00:01", { posts })).bets).toEqual(["Role Player"]);
    world.posts = null;
  });
  it("bets as usual when nobody was questionable", async () => expect((await run("00:00", { uploadedAt: at("23:00").toISOString(), questionable: false, confirmed: true })).bets).toEqual(["Role Player"]));
  it("waits for lineups", async () => expect((await run("00:00", { uploadedAt: at("23:00").toISOString(), questionable: false, confirmed: false })).bets).toEqual([]));
});

it("logs alt lines up to +2000 and skips longer ones", async () => {
  files.clear();
  Object.assign(world, { uploadedAt: at("23:00").toISOString(), questionable: false, confirmed: true, alts: true });
  const bets: PaperBet[] = [];
  await logBets(bets, at("00:00"));
  expect(bets.find((b) => b.kind === "alt")).toMatchObject({ market: "reb", line: 14.5, side: "over", odds: 2000, stake: 12.5, close: { odds: 2000 } }); // half a unit
  world.alts = false;
});

describe("main lines", () => {
  const night = async (mainOver: number, bets: PaperBet[] = [], hm = "00:00") => {
    files.clear();
    Object.assign(world, { uploadedAt: at("23:00").toISOString(), questionable: false, confirmed: true, alts: true, mainOver });
    await logBets(bets, at(hm));
    Object.assign(world, { alts: false, mainOver: -110 });
    return bets;
  };
  const mains = (bets: PaperBet[]) => bets.filter((b) => b.kind === "main");
  it("logs one at 25%+ edge, once, and keeps its closing price current", async () => {
    const bets = await night(200);
    expect(mains(bets)).toMatchObject([{ market: "reb", line: 11.5, side: "over", odds: 200, stake: 25, status: "open" }]);
    expect(mains(bets)[0].edge).toBeGreaterThanOrEqual(0.25);
    await night(180, bets, "00:15");
    expect(mains(bets)).toHaveLength(1);
    expect(mains(bets)[0]).toMatchObject({ odds: 200, close: { odds: 180 } });
  });
  it("skips one under the floor, and first quarter bets the box score can't grade", async () => expect(mains(await night(-110))).toEqual([]));
  it("logs defense markets from 20%, the rest from 25%", async () => {
    // the shortest price that gets logged, 5 cents at a time
    const first = async (market: string, line: number) => {
      for (let odds = 100; odds <= 600; odds += 5) {
        world.extra = [{ id: "d", playerId: "NBA-2", gameId: "g", market, line, alt: false, books: [{ book: "fanduel", line, over: odds, under: null }] }];
        const got = mains(await night(-110)).find((b) => b.market === market);
        world.extra = [];
        if (got) return got.edge;
      }
    };
    const stl = await first("stl", 1.5), ast = await first("ast", 3.5);
    expect(stl).toBeGreaterThanOrEqual(0.2); expect(stl).toBeLessThan(0.24);
    expect(ast).toBeGreaterThanOrEqual(0.25); expect(ast).toBeLessThan(0.29);
  });
  it("doesn't log a bet again that is already there as an alt line", async () => {
    const alt = { id: "old", kind: "alt", sport: "NBA", date: "2026-12-28", playerId: "NBA-2", market: "reb", side: "over", line: 11.5, start: "2026-12-29T00:30:00Z", status: "open" } as PaperBet;
    expect(mains(await night(200, [alt]))).toEqual([]);
  });
});

describe("star ladders", () => {
  const prop = (id: string, playerId: string, line: number, over: number, alt = true) => ({ id, playerId, gameId: "g", market: "pts", line, alt, books: [{ book: "fanduel", line, over, under: null }] });
  const night = async (extra: unknown[], bets: PaperBet[] = [], hm = "00:00") => {
    files.clear();
    Object.assign(world, { uploadedAt: at("23:00").toISOString(), star: 26, questionable: false, confirmed: true, extra });
    await logBets(bets, at(hm));
    world.extra = [];
    return bets.filter((b) => b.kind === "star");
  };
  const main = prop("s0", "NBA-1", 24.5, -110, false);
  it("logs rungs at 25%+ edge above the main line, up to +500, once, on one unit", async () => {
    const all: PaperBet[] = [];
    const rungs = [main, prop("s1", "NBA-1", 29.5, 400), prop("s2", "NBA-1", 31.5, 500), prop("s6", "NBA-1", 34.5, 1200), prop("s3", "NBA-1", 39.5, 5000), prop("s4", "NBA-1", 27.5, -200), prop("s5", "NBA-1", 19.5, 300)];
    const got = await night(rungs, all);
    expect(got.map((b) => b.line)).toEqual([29.5, 31.5]);
    expect(got[0]).toMatchObject({ player: "Joel Embiid", side: "over", main: 24.5, odds: 400, stake: 13.75 });
    expect(got.reduce((a, b) => a + b.stake, 0)).toBe(25);
    expect((await night([...rungs, prop("s7", "NBA-1", 30.5, 450)], all, "00:15")).length).toBe(2); // a rung that turns up later would go past one unit
  });
  it("needs two rungs, and a player on the star list", async () => {
    expect(await night([main, prop("s1", "NBA-1", 29.5, 400)])).toEqual([]);
    expect(await night([prop("r0", "NBA-2", 19.5, -110, false), prop("r1", "NBA-2", 24.5, 500), prop("r2", "NBA-2", 29.5, 1500)])).toEqual([]);
  });
});
