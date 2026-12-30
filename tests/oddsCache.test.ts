import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOddsCache, dueGames, farHeld, fullEvery, horizon, newest, pullEvery, type Built, type OddsStore } from "@/lib/data/oddsCache";

const MIN = 60_000, T0 = Date.parse("2026-12-29T22:00:00Z");
const world = { price: 100, pulls: [] as (string[] | "all")[], fail: new Set<string>(), starts: {} as Record<string, number>, slow: null as null | Promise<void> };
const built = (ids: string[], over: number, at = Date.now()): Built => {
  const ok = ids.filter((id) => !world.fail.has(id));
  return {
    slate: { sport: "NBA", updatedAt: "", teams: {}, players: {}, logs: {}, dvp: {}, allowed: {}, dvpTeams: 30, currentSeason: 2027, games: ids.map((id) => ({ id, sport: "NBA", homeId: "h", awayId: "a", start: new Date(world.starts[id]).toISOString(), spread: 0, total: 0, status: "pregame" })) } as Built["slate"],
    props: ok.map((id) => ({ id: `p-${id}`, playerId: "p", gameId: id, market: "pts", line: 9.5, alt: false, books: [{ book: "kalshi", line: 9.5, over, under: null, updated: "" }] })) as Built["props"],
    builtAt: at, lastPull: at, gameAt: Object.fromEntries(ok.map((id) => [id, at])), triedAt: Object.fromEntries(ids.map((id) => [id, at])),
  };
};
function shared(): OddsStore & { reads: number } {
  let file: string | null = null, v = 0;
  return { reads: 0, version: async () => (file ? String(v) : null), async read() { this.reads++; return file ? JSON.parse(file) : null; }, write: async (b) => { file = JSON.stringify(b); return String(++v); } };
}
const server = (store: OddsStore | null) => createOddsCache({
  store, ttl: () => 60 * MIN,
  build: async (only) => { const over = world.price; world.pulls.push(only ? [...only] : "all"); if (world.slow) await world.slow; return built(only ? [...only] : Object.keys(world.starts), over); },
});
const price = (b: Built, id: string) => b.props.find((p) => p.gameId === id)?.books[0].over;
const later = (min: number) => vi.setSystemTime(Date.now() + min * MIN);

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T0); vi.spyOn(console, "warn").mockImplementation(() => {}); Object.assign(world, { price: 100, pulls: [], fail: new Set(), slow: null, starts: { far: T0 + 10 * 60 * MIN, near: T0 + 3 * 60 * MIN, soon: T0 + 50 * MIN } }); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("how often a game is pulled", () => {
  it("speeds up toward the start and stops after it", () => {
    expect([600, 240, 61, 60, 1].map((m) => pullEvery("NBA", m * MIN) / MIN)).toEqual([Infinity, 5, 5, 2, 2]);
    expect(pullEvery("NFL", 0)).toBe(Infinity);
  });
  it("goes back to the slow pace when credits run low", () => {
    expect(pullEvery("NBA", 50 * MIN, 1000) / MIN).toBe(15);
    expect(pullEvery("NBA", 120 * MIN, 1000)).toBe(Infinity);
    expect(pullEvery("NFL", 120 * MIN, 1000) / MIN).toBe(15);
  });
  it("pulls only the games that are due", async () => {
    const s = server(shared());
    await s.get();
    later(1); await s.get();
    later(1); await s.get();
    later(3); await s.get();
    expect(world.pulls).toEqual(["all", ["soon"], ["near", "soon"]]);
  });
  it("pulls everything hourly", async () => { const s = server(shared()); await s.get(); later(60); await s.get(); expect(world.pulls).toEqual(["all", "all"]); });
});

describe("NFL full pulls", () => {
  const nfl = (start: string): Built => { world.starts = { g: Date.parse(start) }; const b = built(["g"], 1); return { ...b, slate: { ...b.slate, sport: "NFL" } }; };
  const hours = (b: Built, now: string) => fullEvery(b, Date.parse(now), 60 * MIN) / (60 * MIN);
  const thursday = "2027-01-01T01:15:00Z"; // Dec 31, 8:15 PM Eastern
  it("are hourly only on a game day, Eastern time", () => {
    expect(hours(nfl(thursday), "2026-12-31T04:59:00Z")).toBe(12); // Wed 11:59 PM
    expect(hours(nfl(thursday), "2026-12-31T05:01:00Z")).toBe(1); // Thu 12:01 AM
    expect(hours(nfl(thursday), "2027-01-01T01:00:00Z")).toBe(1);
  });
  it("are off on Tuesdays, unless there's a game or nothing is loaded", () => {
    const b = nfl(thursday);
    expect(hours(b, "2026-12-29T05:01:00Z")).toBe(Infinity); // Tue 12:01 AM
    expect(hours(b, "2026-12-30T04:59:00Z")).toBe(Infinity); // Tue 11:59 PM
    expect(hours(b, "2026-12-30T05:01:00Z")).toBe(12); // Wed
    expect(hours(b, "2027-01-01T18:00:00Z")).toBe(12); // Fri
    expect(hours({ ...b, builtAt: 0 }, "2026-12-29T18:00:00Z")).toBe(1);
    expect(hours(nfl("2026-12-30T01:15:00Z"), "2026-12-29T18:00:00Z")).toBe(1);
  });
  it("wait 12 hours with no games, and NBA stays hourly", () => {
    const b = nfl(thursday); b.slate.games = [];
    expect(hours(b, "2026-12-30T23:00:00Z")).toBe(12);
    b.slate.sport = "NBA";
    expect(hours(b, "2026-12-29T23:00:00Z")).toBe(1);
  });
});

describe("two servers", () => {
  it("shows the other server's Refresh right away, for no credits", async () => {
    const store = shared(), a = server(store), b = server(store);
    await a.get(); await b.get();
    world.price = 250; later(1); await b.refresh();
    const n = world.pulls.length;
    expect(price(await a.get(), "far")).toBe(250);
    expect(world.pulls.length).toBe(n);
  });
  it("downloads the saved copy only when it changed", async () => {
    const store = shared(), a = server(store), b = server(store);
    await a.get(); store.reads = 0;
    await b.get(); await b.get(); await b.get(); await a.get();
    expect(store.reads).toBe(1);
  });
  it("doesn't undo a pull saved while it was busy", async () => {
    const store = shared(), a = server(store), b = server(store);
    await a.get(); await b.get(); later(1);
    let done = () => {};
    world.slow = new Promise((r) => (done = r)); world.price = 111;
    const slow = a.refreshGame("near");
    await vi.waitFor(() => expect(world.pulls.length).toBe(2));
    world.slow = null; world.price = 222; await b.refreshGame("far");
    done(); await slow;
    const saved = (await store.read())!;
    expect([price(saved, "near"), price(saved, "far")]).toEqual([111, 222]);
  });
});

describe("failed pulls", () => {
  it("keep the game's old lines and age, and wait before trying again", async () => {
    const s = server(shared()); await s.get();
    world.fail.add("soon"); world.price = 300; later(5);
    const b = await s.get();
    expect([price(b, "soon"), price(b, "near")]).toEqual([100, 300]);
    expect(b.gameAt!.soon).toBe(T0);
    expect(dueGames(b, Date.now())).toEqual([]);
    later(2); expect(dueGames(b, Date.now())).toEqual(["soon"]);
  });
  it("keep a game's lines when it is missing from a full pull", async () => {
    const s = server(shared()); await s.get();
    world.fail.add("far"); world.price = 300; later(60);
    const b = await s.get();
    expect([price(b, "far"), price(b, "near")]).toEqual([100, 300]);
    expect(b.gameAt!.far).toBe(T0);
  });
  it("keep the whole slate and retry in 5 minutes", async () => {
    const s = server(shared()); await s.get();
    world.fail = new Set(Object.keys(world.starts)); later(200); // every game has started or is close
    const b = await s.get();
    expect(b.props.length).toBe(3);
    const fulls = () => world.pulls.filter((p) => p === "all").length;
    await s.get(); expect(fulls()).toBe(2);
    later(5); await s.get(); expect(fulls()).toBe(3);
  });
  it("tell the person who pressed the arrow", async () => {
    const s = server(shared()); await s.get(); later(1); world.fail.add("far");
    await expect(s.refreshGame("far")).rejects.toThrow("No odds came back");
    await expect(s.refreshGame("nope")).rejects.toThrow("not on the slate");
  });
  it("don't leave a new server empty for an hour", async () => {
    const s = server(null); world.fail = new Set(Object.keys(world.starts));
    expect((await s.get()).props).toEqual([]);
    world.fail.clear(); later(5);
    expect((await s.get()).props.length).toBe(3);
  });
});

it("keeps the credit count from the later pull", () => {
  world.starts = { far: T0 };
  const a = { ...built(["far"], 1, T0), lastPull: T0 + MIN, meta: { creditsRemaining: 5 } }, b = { ...built(["far"], 1, T0), gameAt: { far: T0 + 1 }, meta: { creditsRemaining: 9 } };
  expect([newest(a, b).meta, newest(b, a).meta]).toEqual([a.meta, a.meta]);
});

it("reads copies saved before this change", () => {
  world.starts = { far: T0 };
  const old = built(["far"], 1, T0 - 5 * MIN); delete old.triedAt;
  expect(price(newest(old, built(["far"], 2)), "far")).toBe(2);
});

describe("NFL a week ahead", () => {
  const H = 60 * MIN, thu = Date.parse("2027-01-01T01:15:00Z"), sun = Date.parse("2027-01-03T18:00:00Z"); // Thu 8:15 PM and Sun 1 PM Eastern
  const pulls: string[][] = [];
  const nflServer = (store: OddsStore | null) => createOddsCache({
    store, ttl: () => H,
    build: async (only, skip) => {
      const ids = only ? [...only] : Object.keys(world.starts), ask = ids.filter((id) => !skip?.has(id));
      pulls.push(ask);
      const b = built(ids, world.price);
      const mine = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([id]) => ask.includes(id)));
      const who = Object.fromEntries(ask.map((id) => [`p-${id}`, { id: `p-${id}`, name: `${world.price}` }])) as unknown as Built["slate"]["players"];
      return { ...b, props: b.props.filter((p) => ask.includes(p.gameId)).map((p) => ({ ...p, playerId: `p-${p.gameId}` })), gameAt: mine(b.gameAt!), triedAt: mine(b.triedAt!), slate: { ...b.slate, sport: "NFL", players: who } };
    },
  });
  beforeEach(() => { pulls.length = 0; world.starts = { thu, sun }; });

  it("looks 7 days ahead for NFL and 36 hours for the rest", () => {
    expect([horizon("NFL"), horizon("NBA"), horizon("CFB")].map((h) => h / H)).toEqual([168, 36, 36]);
  });
  it("keeps the whole slate when Wednesday's pull comes before Thursday is within 36 hours", async () => {
    vi.setSystemTime(Date.parse("2026-12-30T00:48:00Z")); // Tue 7:48 PM
    const s = nflServer(shared()); await s.get();
    vi.setSystemTime(Date.parse("2026-12-30T12:49:00Z")); world.price = 200; // Wed 7:49 AM
    const b = await s.get();
    expect(pulls).toEqual([["thu", "sun"], ["thu", "sun"]]);
    expect([price(b, "thu"), price(b, "sun")]).toEqual([200, 200]);
  });
  it("on a game day pulls near games hourly and far ones every 12 hours, and shows their real age", async () => {
    vi.setSystemTime(Date.parse("2026-12-31T13:00:00Z")); // Thu 8 AM
    const s = nflServer(shared()), t0 = Date.now(); await s.get();
    world.price = 200; later(60);
    let b = await s.get();
    expect(pulls[1]).toEqual(["thu"]);
    expect([price(b, "thu"), price(b, "sun")]).toEqual([200, 100]);
    expect(b.gameAt!.sun).toBe(t0);
    later(60 * 11); b = await s.get();
    expect(pulls.at(-1)).toContain("sun");
    expect(price(b, "sun")).toBe(200);
  });
  it("Refresh pulls every game", async () => {
    vi.setSystemTime(Date.parse("2026-12-31T13:00:00Z"));
    const s = nflServer(shared()); await s.get(); later(6); await s.refresh();
    expect(pulls[1]).toEqual(["thu", "sun"]);
  });
  it("leaves far games alone on a Tuesday with a game", async () => {
    vi.setSystemTime(Date.parse("2026-12-29T14:00:00Z"));
    const b = await nflServer(null).get();
    expect([...farHeld(b, Date.now() + 14 * H)]).toEqual(["thu", "sun"]);
    expect([...farHeld({ ...b, slate: { ...b.slate, sport: "NBA" } }, Date.now())]).toEqual([]);
  });
  it("counts a pull as done when every game was left alone", async () => {
    vi.setSystemTime(Date.parse("2026-12-30T15:00:00Z"));
    world.starts = { sun }; const store = shared(), s = nflServer(store); await s.get();
    const saved = (await store.read())!; await store.write({ ...saved, builtAt: saved.builtAt - 13 * H }); // full pull is due, its games are not
    const b = await nflServer(store).get();
    expect([pulls.at(-1), price(b, "sun"), b.builtAt]).toEqual([[], 100, Date.now()]);
  });
  it("drops finished games and their players, and takes a moved start time", async () => {
    vi.setSystemTime(Date.parse("2026-12-31T13:00:00Z"));
    const s = nflServer(shared()); await s.get();
    world.starts = { sun: sun + 3 * H }; later(60);
    const b = await s.get();
    expect(b.slate.games.map((g) => [g.id, Date.parse(g.start)])).toEqual([["sun", sun + 3 * H]]);
    expect(Object.keys(b.slate.players)).toEqual(["p-sun"]);
  });
});
