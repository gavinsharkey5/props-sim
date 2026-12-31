import { describe, expect, it } from "vitest";
import type { SnapRow, SnapSeason } from "@/lib/snapCounts";
import type { TargetSeason } from "@/lib/targets";
import type { RedZoneSeason } from "@/lib/redZone";
import { inRedZone, passShare, usageAvg, usageGames, usageOf, usageTabs, withUsageTabs } from "@/lib/usage";

const row = (game: string, week: number, o: Partial<SnapRow> = {}): SnapRow => ({ game, week, team: "LAR", opp: "SF", id: "A", pos: "WR", off: 40, offPct: 0.8, def: 0, defPct: 0, st: 0, stPct: 0, ...o });
const season = (rows: SnapRow[]): SnapSeason => ({ season: 2026, updated: "", rows, players: { A: { name: "A", espn: "9" }, B: { name: "B", espn: "8" } }, schedule: {} });
const tgt = (game: string, week: number, id: string, n: number) => ({ game, week, team: "LAR", opp: "SF", id, name: id, pos: "WR", tgt: n, rec: n - 2, yds: 0 });
const days = { "2026_01_SF_LA": "2026-09-13", "2026_02_LA_SF": "2026-09-20", "2026_03_SF_LA": "2026-09-27" };

describe("player snaps and targets", () => {
  const t: TargetSeason = { season: 2026, updated: "", rows: [tgt("2026_01_SF_LA", 1, "A", 6), tgt("2026_01_SF_LA", 1, "B", 14), tgt("2026_02_LA_SF", 2, "B", 30)] };
  const s = season([row("2026_03_SF_LA", 3), row("2026_01_SF_LA", 1), row("2026_02_LA_SF", 2, { off: 10, offPct: 0.2 }), row("2026_01_SF_LA", 1, { id: "B" })]);

  it("lists his games in order, with 0 when he wasn't thrown to and nothing when targets aren't in yet", () => {
    const g = usageGames("9", s, t, days);
    expect(g.map((x) => [x.date, x.home, x.oppId, x.snaps, x.targets])).toEqual([
      ["2026-09-13", true, "NFL-SF", [40, 0.8], [6, 0.3]],
      ["2026-09-20", false, "NFL-SF", [10, 0.2], [0, 0]],
      ["2026-09-27", true, "NFL-SF", [40, 0.8], undefined],
    ]);
    expect(g.map((x) => x.rec)).toEqual([4, 0, undefined]);
    expect(usageOf(g, "targets")).toHaveLength(2);
    expect(usageAvg(usageOf(g, "targets"), "targets", 0)).toBe(3);
    expect(usageAvg([], "snaps", 0)).toBeNull();
  });

  it("filters to red zone targets, keeping games without one", () => {
    const red = (game: string, week: number, id: string, tgt: number, rec: number) => ({ game, week, team: "LAR", opp: "SF", id, name: id, pos: "WR", pass: 0, rush: 0, tgt, rec });
    const z: RedZoneSeason = { season: 2026, updated: "", rows: [red("2026_01_SF_LA", 1, "A", 3, 2), red("2026_01_SF_LA", 1, "B", 3, 1)], played: { LAR: [1, 2] } };
    const g = inRedZone(usageGames("9", s, t, days, z)); // week 3 isn't in the red zone data
    expect(g.map((x) => [x.targets, x.rec, x.of])).toEqual([[[3, 0.5], 2, 6], [[0, 0], 0, 0]]);
    expect([usageAvg(g, "targets", 0), usageAvg(g, "targets", 1)]).toEqual([1.5, 0.5]); // the game with no team throws there doesn't lower his share
  });

  it("puts his receiving yards inside his team's passing yards, with a plain bar when there's no team total", () => {
    const g = usageGames("9", s, { ...t, pass: { "2026_01_SF_LA LAR": 250, "2026_02_LA_SF LAR": 200 } }, days);
    expect(g.map((x) => x.passYds)).toEqual([250, 200, undefined]);
    const p = passShare(g, [100, -4, 60], g, (v) => v > 64.5);
    expect(p.values).toEqual([250, 200, 60]);
    expect(p.inner.notes).toEqual([{ text: "40%", heat: 1 }, { text: "0%", heat: 0 }, null]);
    expect(p.inner.hits).toEqual([true, false, false]);
    expect(p.share).toBeCloseTo(96 / 450);
  });

  it("adds up receivers for a season saved before team passing yards were", () => {
    const old = { ...t, rows: t.rows.map((r) => ({ ...r, yds: 50 })) };
    expect(usageGames("9", s, old, days).map((x) => x.passYds)).toEqual([100, 50, undefined]);
  });

  it("leaves out games he dressed for but didn't play, and uses defensive snaps for a defender", () => {
    const g = usageGames("9", season([row("2026_01_SF_LA", 1, { off: 0, offPct: 0, def: 55, defPct: 0.9 }), row("2026_02_LA_SF", 2, { off: 0, offPct: 0 })]), null, days);
    expect(usageOf(g, "snaps").map((x) => x.snaps)).toEqual([[55, 0.9]]);
  });

  it("gives a Targets tab only to players who are thrown to", () => {
    expect(["WR", "QB", "LB"].map((p) => usageTabs(p).map((x) => x.key))).toEqual([["snaps", "targets"], ["snaps"], ["snaps"]]);
  });

  it("puts Targets first for receivers and tight ends, and before receiving for backs", () => {
    const order = (pos: string, ...keys: string[]) => withUsageTabs(keys.map((key) => ({ key, label: key })), pos).map((x) => x.key);
    expect(order("WR", "rec_yds", "rec")).toEqual(["targets", "rec_yds", "rec", "snaps"]);
    expect(order("TE", "rec")).toEqual(["targets", "rec", "snaps"]);
    expect(order("RB", "rush_yds", "rec", "rec_yds", "anytime_td")).toEqual(["rush_yds", "targets", "rec", "rec_yds", "anytime_td", "snaps"]);
    expect(order("RB", "rush_yds")).toEqual(["rush_yds", "targets", "snaps"]);
    expect(order("QB", "pass_yds")).toEqual(["pass_yds", "snaps"]);
  });
});
