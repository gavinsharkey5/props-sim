import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: () => unknown) => f }));
import { hourPieces, teamsIn, underdogPosts, type RosterTeam } from "@/lib/data/underdog";

const at = (s: string) => Date.parse(`2026-12-31T${s}Z`);
const teams: RosterTeam[] = [
  { abbr: "HOU", name: "Houston Rockets", players: ["Steven Adams", "Jabari Smith Jr."] }, { abbr: "GSW", name: "Golden State Warriors", players: ["Stephen Curry"] },
  { abbr: "PHI", name: "Philadelphia 76ers", players: ["Joel Embiid"] }, { abbr: "POR", name: "Portland Trail Blazers", players: [] }, { abbr: "DEN", name: "Denver Nuggets", players: ["Nikola Jokić"] },
];
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Underdog posts", () => {
  it("finds the team by its name or by a player", () => {
    expect(teamsIn("Status alert: Steven Adams active Wednesday but will only play in case of emergency, per coach Udoka.", teams)).toEqual(["HOU"]);
    expect(teamsIn("Lineup alert: Warriors will start Podziemski, Santos, Leons, Lendeborg, Bassey on Wednesday.", teams)).toEqual(["GSW"]);
    expect(teamsIn("Joel Embiid's ankle:\nquestionable", teams)).toEqual(["PHI"]);
    expect(teamsIn("Injury alert: Nikola Jokic (wrist) out; Trail Blazers and 76ers next", teams)).toEqual(["PHI", "POR", "DEN"]);
    expect(teamsIn("Jayson Tatum no-look pass", teams)).toEqual([]);
  });
  it("asks for each finished hour separately", () => {
    const p = hourPieces(at("02:30:00"), 2);
    expect(p).toEqual([{ start: at("00:00:00"), closed: true }, { start: at("01:00:00"), closed: true }, { start: at("02:00:00"), closed: false }]);
    expect(hourPieces(at("02:00:30"), 1).map((x) => x.closed)).toEqual([false, false]);
  });
  it("reads NFL practice reports from the NFL account, a day back", async () => {
    const nfl: RosterTeam[] = [{ abbr: "SF", name: "San Francisco 49ers", players: [] }, { abbr: "PHI", name: "Philadelphia Eagles", players: ["DeVonta Smith"] }];
    expect(teamsIn("DeVonta Smith (calf) doesn't practice Wednesday.", nfl)).toEqual(["PHI"]);
    expect(teamsIn("49ers place two players on IR", nfl)).toEqual(["SF"]);
    vi.stubEnv("X_BEARER_TOKEN", "test");
    const asked: URL[] = [];
    vi.stubGlobal("fetch", async (u: string) => { asked.push(new URL(u)); return Response.json({}); });
    expect(await underdogPosts("NFL", at("02:30:00"))).toEqual([]);
    expect(asked).toHaveLength(25);
    expect(asked[0].searchParams.get("query")).toMatch(/^from:UnderdogNFL .*practice/);
    expect(asked[0].searchParams.get("query")!.length).toBeLessThanOrEqual(512);
  });
  it("gives a shared name to the right player's team", () => {
    const team = (abbr: string, name: string, pos: Record<string, string>): RosterTeam => ({ abbr, name, players: Object.keys(pos), pos });
    const nfl = [
      team("CAR", "Carolina Panthers", { "DeVonta Smith": "DB" }), team("PHI", "Philadelphia Eagles", { "DeVonta Smith": "WR", "Michael Carter II": "DB" }),
      team("TEN", "Tennessee Titans", { "Michael Carter": "RB", "Jaylon Jones": "DB" }), team("JAX", "Jacksonville Jaguars", { "Jaylon Jones": "DB" }),
      team("MIN", "Minnesota Vikings", { "Byron Murphy Jr.": "DB" }), team("SEA", "Seattle Seahawks", { "Byron Murphy II": "DL" }),
    ];
    expect(teamsIn("DeVonta Smith (calf) doesn't practice Wednesday.", nfl)).toEqual(["PHI"]);
    expect(teamsIn("Panthers CB DeVonta Smith (knee) limited in practice.", nfl)).toEqual(["CAR"]);
    expect(teamsIn("Michael Carter (hip) limited in practice.", nfl)).toEqual(["TEN"]);
    expect(teamsIn("Michael Carter II (hip) limited in practice.", nfl)).toEqual(["PHI"]);
    expect(teamsIn("Byron Murphy II (ankle) doesn't practice.", nfl)).toEqual(["SEA"]);
    expect(teamsIn("Jaylon Jones (ankle) doesn't practice.", nfl)).toEqual(["TEN", "JAX"]); // two CBs: can't tell
    expect(teamsIn("DeVonta Smith (calf), Jaylon Jones (ankle) out; Titans next", nfl)).toEqual(["PHI", "TEN"]);
  });
  it("does nothing without a key", async () => {
    vi.stubEnv("X_BEARER_TOKEN", "");
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect(await underdogPosts()).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it("cleans, sorts and dedupes posts, and survives a failed hour", async () => {
    vi.stubEnv("X_BEARER_TOKEN", "test");
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    let n = 0; const asked: URL[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      if (!u.includes("api.x.com")) return Response.json({});
      asked.push(new URL(u));
      if (++n === 1) return new Response("no", { status: 503 });
      return Response.json(n < 4 ? { data: [{ id: "1", text: "Status alert: A &amp; B\n\nout https://t.co/abc", created_at: "2026-12-31T00:01:00Z" }, { id: "2", text: "newer", created_at: "2026-12-31T00:05:00Z" }] } : {});
    });
    const got = await underdogPosts("NBA", at("02:30:00"));
    expect(got!.map((p) => [p.id, p.text])).toEqual([["2", "newer"], ["1", "Status alert: A & B out"]]);
    expect(asked[0].searchParams.get("start_time")).toBe("2026-12-30T20:00:00Z");
    expect(asked.at(-1)!.searchParams.has("end_time")).toBe(false);
    vi.stubGlobal("fetch", async () => new Response("", { status: 402 }));
    expect(await underdogPosts("NBA", at("02:30:00"))).toBeNull();
    quiet.mockRestore();
  });
});
