import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: () => unknown) => f }));
import type { EspnInjury } from "@/lib/data/news";
import { buildTeam, parseUsage, type NflDepth, type Usage } from "@/lib/data/nflLineups";
import { fieldSpots } from "@/lib/nflField";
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
    expect(t.injured.filter((p) => p.starter).map((p) => p.name)).toEqual(["Sewell"]); // Manu is a backup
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
    expect(t.injured.map((p) => !!p.starter)).toEqual([true, false]); // one S per team at QB
    expect(t.injured.map((p) => p.fill)).toEqual(["Third", "Third"]); // the table still says who plays
  });
  it("shows 11 on defense by sitting whoever plays least up front", () => {
    const t = buildTeam(team, chart(DEF43), new Map(), { w: use(0.4), m: use(1), s: use(0.6) });
    expect(t.defense).toHaveLength(11);
    expect(t.base?.slot).toBe("wlb");
    // a backup's low snaps don't bench the spot a hurt regular plays
    const u = buildTeam(team, chart({ ...DEF43, mlb: ["sub", ["Campbell", "Injured Reserve"]] }), new Map(), { w: use(0.7), sub: use(0.1), Campbell: use(0.94), s: use(0.3) });
    expect(u.base?.slot).toBe("slb");
  });
  it("averages the last four games", () => {
    const row = (d: string, off: string, def = "0") => ({ pfr_game_id: `2026${d}0det`, pfr_player_id: "x", game_type: "REG", offense_pct: off, defense_pct: def, offense_snaps: "50", defense_snaps: "0" });
    const got = parseUsage([row("0913", "0"), row("0920", "0.8"), row("0927", "0.8"), row("1004", "0.4"), row("1011", "0", "0.4")], { x: "7" })["7"];
    expect(got.snaps).toBeCloseTo(0.6);
    expect(got.usual).toBe(false);
  });
  it("gives every player his own place on the field, five across at most on phones", () => {
    const o = Object.fromEntries(["wr1", "wr2", "wr3", "lt", "lg", "c", "rg", "rt", "te", "qb", "rb"].map((s) => [s, [s]]));
    const d34 = { lde: ["a"], nt: ["b"], rde: ["c1"], wlb: ["d"], lilb: ["e"], rilb: ["f"], slb: ["g"], lcb: ["h"], ss: ["i"], fs: ["j"], rcb: ["k"], nb: ["l"] };
    for (const d of [DEF43, d34]) {
      const t = buildTeam(team, chart({ ...o, ...d }), new Map(), {}), all = fieldSpots(t.offense, t.defense);
      expect(all).toHaveLength(22);
      for (const size of ["wide", "phone"] as const) {
        const w = size === "wide" ? 9.4 : 19;
        for (const a of all) for (const b of all) if (a !== b && Math.abs(a[size].y - b[size].y) < 80) expect(Math.abs(a[size].x - b[size].x)).toBeGreaterThanOrEqual(w);
      }
    }
  });
});
