import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: () => unknown) => f }));
import type { EspnInjury } from "@/lib/data/news";
import { buildTeam, parseUsage, starterIds, type NflDepth, type Usage } from "@/lib/data/nflLineups";
import { baseDefense, fieldSpots, twoTightEnds } from "@/lib/nflField";
import type { Team } from "@/lib/types";

const team = { id: "NFL-DET", sport: "NFL", abbr: "DET", name: "Detroit Lions", color: "#000", record: "" } as Team;
const chart = (slots: Record<string, (string | [string, string])[]>): NflDepth => ({ depthchart: [{ positions: Object.fromEntries(Object.entries(slots).map(([k, v]) =>
  [k, { athletes: v.map((a) => (typeof a === "string" ? { id: a, displayName: a } : { id: a[0], displayName: a[0], injuries: [{ status: a[1] }] })) }])) }] });
const use = (snaps: number, total = 500): Usage => ({ snaps, usual: snaps >= 0.5, total });
const hurt = (id: string, status: string): [string, EspnInjury] => [id, { id, status, date: "2026-12-30T12:00Z", athlete: { id, displayName: id } }];
const DEF43 = { lde: ["de1"], ldt: ["dt1"], rdt: ["dt2"], rde: ["de2"], wlb: ["w"], mlb: ["m"], slb: ["s"], lcb: ["cb1"], ss: ["ss"], fs: ["fs"], rcb: ["cb2"], nb: ["nb"] };
const spot = (t: ReturnType<typeof buildTeam>, slot: string) => [...t.offense, ...t.defense].find((s) => s.slot === slot)!;

describe("NFL lineups", () => {
  it("puts the first player who can play on the field and names the regular he replaces", () => {
    const t = buildTeam(team, chart({ lt: ["Borom", ["Manu", "Out"], ["Sewell", "Injured Reserve"]], rt: ["Miller", "Borom"] }), new Map(), { Sewell: use(0.9), Manu: use(0.1) });
    expect(spot(t, "lt").player?.name).toBe("Borom");
    expect(spot(t, "lt").missing.map((p) => p.name)).toEqual(["Sewell"]);
    expect(spot(t, "rt").next).toBeUndefined(); // Borom is already playing left tackle
    expect(t.injured.find((p) => p.name === "Sewell")?.fill).toBe("Borom");
    expect(t.injured.filter((p) => p.string === 1).map((p) => p.name)).toEqual(["Sewell"]); // Manu is a backup
  });
  it("skips a first-stringer ESPN just ruled out, and never uses one player twice", () => {
    const t = buildTeam(team, chart({ wr1: ["A", "B"], wr2: ["B", "C"] }), new Map([hurt("A", "Out")]), { A: use(0.9) });
    expect(spot(t, "wr2").player?.name).toBe("B");
    expect(spot(t, "wr1").player).toBeUndefined();
    expect(spot(t, "wr1").missing[0].name).toBe("A");
  });
  it("trusts the newer injury list over the depth chart's old tag", () => {
    const t = buildTeam(team, chart({ rb: [["Gibbs", "Questionable"]] }), new Map([hurt("Gibbs", "Active")]), {});
    expect(spot(t, "rb").player?.status).toBeUndefined();
    expect(t.injured).toEqual([]);
  });
  it("doesn't call a hurt backup QB missing", () => {
    const t = buildTeam(team, chart({ qb: ["Third", ["Starter", "Injured Reserve"], ["Backup", "Out"]] }), new Map(), { Third: use(0.5, 200), Starter: use(1, 900), Backup: use(1, 60) });
    expect(spot(t, "qb").missing.map((p) => p.name)).toEqual(["Starter"]);
    expect(t.injured.map((p) => p.string)).toEqual([1, undefined]); // one S per team at QB
    expect(t.injured.map((p) => p.fill)).toEqual(["Third", "Third"]); // the table still says who plays
  });
  it("knows the regular QB from the season's first game and from snaps for this team only", () => {
    const snaps = {
      Now: { ...use(1, 900), by: { ARI: 700, DET: 200 } }, Opener: { ...use(1, 224), by: { DET: 224 }, opened: ["DET"] }, Filler: { ...use(1, 325), by: { DET: 325 } },
    };
    const qb = (...outs: string[]) => buildTeam(team, chart({ qb: ["Now", ...["Opener", "Filler"].map((n): [string, string] | string => (outs.includes(n) ? [n, "Injured Reserve"] : n))] }), new Map(), snaps);
    expect(spot(qb("Opener", "Filler"), "qb").missing.map((p) => p.name)).toEqual(["Opener"]);
    const lock = { Now: { ...use(1, 705), by: { DET: 705 }, opened: ["DET"] }, Opener: { ...use(1, 239), by: { DET: 239 }, opened: ["DET"] } };
    expect(spot(buildTeam(team, chart({ qb: ["Now", ["Opener", "Out"]] }), new Map(), lock), "qb")).toMatchObject({ missing: [], player: { string: 1 } }); // came in for a hurt starter
    expect(spot(qb("Filler"), "qb").missing.map((p) => p.name)).toEqual(["Filler"]); // a healthy opener on the bench lost the job
  });
  it("numbers whoever is playing by how many are ahead of him, hurt or not", () => {
    const t = buildTeam(team, chart({ lt: ["Borom", ["Sewell", "Injured Reserve"], ["Hubbard", "Out"]], lg: [["Rag", "Out"], "Mahogany", "Next"], c: [["Mays", "Questionable"], "Scruggs"], rt: ["Miller"] }), new Map(), { Sewell: use(0.9), Hubbard: use(0.6) });
    expect(["lt", "lg", "c", "rt"].map((s) => spot(t, s).player?.string)).toEqual([3, 2, 1, 1]);
    expect(t.injured.map((p) => [p.name, p.string, p.fill, p.fillString])).toEqual([["Sewell", 1, "Borom", 3], ["Hubbard", 1, "Borom", 3], ["Rag", undefined, undefined, undefined], ["Mays", 1, "Scruggs", 2]]);
  });
  it("doesn't call a regular a backup when the team's other regular is out", () => {
    const log = (...x: number[]) => Object.fromEntries(x.map((v, g) => [`g${g}`, v]));
    const smythe = { ...use(0.6), log: log(0.6, 0.6, 0.6, 0) }, both = { ...use(0.7), log: log(0.7, 0.3, 0.7, 0.9) }, after = { ...use(0.9), log: log(0.1, 0.1, 0.2, 0.9) };
    const string = (name: string, u: Usage) => {
      const t = buildTeam(team, chart({ te: [name, ["Smythe", "Out"]] }), new Map(), { [name]: u, Smythe: smythe });
      return spot(t, "te").player?.string;
    };
    expect(string("Andrews", both)).toBe(1);
    expect(string("Andrews", after)).toBe(2); // only plays because Smythe is out
    expect(string("Brock Bowers", after)).toBe(1);
  });
  it("gives the injury bar the same starters, hurt or playing", () => {
    const t = buildTeam(team, chart({ lt: ["Borom", ["Sewell", "Injured Reserve"], ["Manu", "Out"]], rt: ["Miller"], wr1: [["A", "Questionable"], "B"] }), new Map(), { Sewell: use(0.9) });
    expect([...starterIds([t])].sort()).toEqual(["A", "Miller", "Sewell"]);
  });
  it("marks your stars, counts them as starters when out, and skips a defender with the same name", () => {
    const t = buildTeam(team, chart({ rb: ["Bigsby", ["Saquon Barkley", "Injured Reserve"]], lcb: ["DeVonta Smith"] }), new Map(), { "Saquon Barkley": use(0.3) });
    expect(spot(t, "rb").missing[0]).toMatchObject({ star: true, string: 1 });
    expect(spot(t, "rb").player?.string).toBe(2);
    expect(spot(t, "lcb").player?.star).toBeUndefined();
  });
  it("shows 11 on defense by sitting whoever plays least up front", () => {
    const t = buildTeam(team, chart(DEF43), new Map(), { w: use(0.4), m: use(1), s: use(0.6) });
    expect(t.defense).toHaveLength(11);
    expect(t.base?.slot).toBe("wlb");
    // a backup's low snaps don't bench the spot a hurt regular plays
    const u = buildTeam(team, chart({ ...DEF43, mlb: ["sub", ["Campbell", "Injured Reserve"]] }), new Map(), { w: use(0.7), sub: use(0.1), Campbell: use(0.94), s: use(0.3) });
    expect(u.base?.slot).toBe("slb");
  });
  it("counts snaps by team and finds who opened the season at QB", () => {
    const row = (d: string, id: string, t: string, n: string) => ({ pfr_game_id: `2026${d}0xxx`, pfr_player_id: id, game_type: "REG", position: "QB", team: t, offense_pct: "1", offense_snaps: n, defense_snaps: "0" });
    const got = parseUsage([row("0920", "b", "LA", "60"), row("0913", "a", "LA", "50"), row("0913", "b", "LA", "9"), row("0927", "a", "NYG", "40")], { a: "1", b: "2" });
    expect(got["1"]).toMatchObject({ by: { LAR: 50, NYG: 40 }, opened: ["LAR", "NYG"] });
    expect(got["2"].opened).toEqual(["LAR"]);
  });
  it("averages the last four games", () => {
    const row = (d: string, off: string, def = "0") => ({ pfr_game_id: `2026${d}0det`, pfr_player_id: "x", game_type: "REG", offense_pct: off, defense_pct: def, offense_snaps: "50", defense_snaps: "0" });
    const got = parseUsage([row("0913", "0"), row("0920", "0.8"), row("0927", "0.8"), row("1004", "0.4"), row("1011", "0", "0.4")], { x: "7" })["7"];
    expect(got.snaps).toBeCloseTo(0.6);
    expect(got.usual).toBe(false);
  });
  it("swaps the receiver who plays least for the busiest backup tight end", () => {
    const t = buildTeam(team, chart({ wr1: ["A"], wr2: ["B"], wr3: ["C"], te: ["T1", "T2", "T3", ["T0", "Out"]] }), new Map(), { A: use(0.9), B: use(0.3), C: use(0.7), T1: use(0.8), T2: use(0.1), T3: use(0.4) });
    const two = twoTightEnds(t);
    expect(two.map((s) => [s.slot, s.player?.name])).toEqual([["wr1", "A"], ["te", "T1"], ["wr2", "C"], ["te2", "T3"]]);
    expect(t.offense).toHaveLength(4); // the usual lineup is untouched
    expect(buildTeam(team, chart({ wr1: ["A"], wr2: ["B"], wr3: ["C"], te: ["T1", ["T2", "Out"]] }), new Map(), {}).te2).toBeUndefined();
  });
  it("moves a hurt tight end under the one who takes his snaps", () => {
    const log = { a: 0.6, b: 0.6, c: 0.6 };
    const t = buildTeam(team, chart({ wr1: ["A"], wr2: ["B"], wr3: ["C"], te: ["Andrews", "Hibner", ["Smythe", "Out"]] }), new Map(), { Andrews: { ...use(0.6), log }, Smythe: { ...use(0.6), log } });
    expect(spot(t, "te").missing.map((p) => p.name)).toEqual(["Smythe"]);
    expect(twoTightEnds(t).filter((s) => s.missing.length).map((s) => [s.player?.name, s.missing[0].name])).toEqual([["Hibner", "Smythe"]]);
  });
  it("puts the front seven back together in base", () => {
    const t = buildTeam(team, chart(DEF43), new Map(), { w: use(0.4), m: use(1), s: use(0.6) }), slots = baseDefense(t).map((s) => s.slot);
    expect(slots).toHaveLength(11);
    expect(slots).toContain("wlb");
    expect(slots).not.toContain("nb");
  });
  it("gives every player his own place on the field, six across at most on phones", () => {
    const o = Object.fromEntries(["wr1", "wr2", "wr3", "lt", "lg", "c", "rg", "rt", "te", "qb", "rb"].map((s) => [s, [s]]));
    const d34 = { lde: ["a"], nt: ["b"], rde: ["c1"], wlb: ["d"], lilb: ["e"], rilb: ["f"], slb: ["g"], lcb: ["h"], ss: ["i"], fs: ["j"], rcb: ["k"], nb: ["l"] };
    for (const d of [DEF43, d34]) for (const heavy of [false, true]) {
      const t = buildTeam(team, chart({ ...o, te: ["te", "te2"], ...d }), new Map(), {}), all = heavy ? fieldSpots(twoTightEnds(t), baseDefense(t)) : fieldSpots(t.offense, t.defense);
      expect(all).toHaveLength(22);
      const at = (slot: string) => all.find((p) => p.spot.slot === slot)!.phone;
      expect([at("qb").x, at("rb").x]).toEqual([at("c").x, at("c").x]); // lined up behind the center
      expect(at("te").y - at("rt").y).toBe(10); // right of the tackle, a step back
      expect(at("te").x).toBeGreaterThan(at("rt").x);
      const backers = all.filter((x) => ["wlb", "mlb", "slb", "lilb", "rilb"].includes(x.spot.slot) && !(d === d34 && /^[ws]lb$/.test(x.spot.slot)));
      const rush = all.filter((x) => ["rde", "rdt", "nt", "ldt", "lde"].includes(x.spot.slot));
      for (const cb of ["rcb", "lcb"]) { // corners below the linebackers, above the line
        for (const b of backers) expect(at(cb).y).toBeGreaterThan(b.phone.y);
        for (const r of rush) expect(at(cb).y).toBeLessThan(r.phone.y);
      }
      expect(at("c").y < at("qb").y && at("qb").y < at("rb").y).toBe(true);
      for (const size of ["wide", "phone"] as const) {
        const w = size === "wide" ? 9.4 : 16;
        for (const a of all) for (const b of all) if (a !== b && Math.abs(a[size].y - b[size].y) < 80) expect(Math.abs(a[size].x - b[size].x)).toBeGreaterThanOrEqual(w);
      }
    }
  });
});
