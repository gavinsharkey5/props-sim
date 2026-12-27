import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit";
import { MARKET_BY_KEY } from "@/lib/markets";
import { DEFAULT_SIM_SETTINGS, buildModel } from "@/lib/sim";

// Every fair price Unabated showed for CIN @ IND, Dec 26 2026, with the same projections loaded on both sites.
const csv = readFileSync(new URL("./fixtures/unabated-nfl-2026-12-26-cin-ind.csv", import.meta.url), "utf8");

// [market, positions, average gap allowed, largest gap allowed], in percentage points of fair probability.
// Yardage and completions can't reach zero: Unabated shows those rounded to a whole percent.
const LIMITS: [string, RegExp, number, number][] = [
  ["Receptions", /./, 0.1, 0.15],
  ["Rushing Attempts", /./, 0.1, 0.15],
  ["Anytime Touchdown Scorer", /./, 0.06, 0.15],
  ["Receiving Yards", /WR/, 0.75, 1.5],
  ["Receiving Yards", /TE/, 0.75, 1.5],
  ["Receiving Yards", /RB/, 0.75, 1.5],
  ["Rushing Yards", /RB/, 0.75, 1.5],
  ["Passing Yards", /QB/, 0.75, 1.5],
  ["Passing Completions", /QB/, 0.75, 1.0],
];

describe("Unabated parity, Dec 26 2026 (CIN @ IND)", () => {
  const { lines } = runAudit(csv, DEFAULT_SIM_SETTINGS);
  it("prices every captured line", () => {
    expect(lines).toHaveLength(137);
    expect(lines.every((l) => l.diff != null)).toBe(true);
  });
  for (const [market, pos, avg, max] of LIMITS)
    it(`${market} ${pos.source}: average <= ${avg}, worst <= ${max}`, () => {
      const d = lines.filter((l) => l.market === market && pos.test(l.pos)).map((l) => Math.abs(l.diff!));
      expect(d.length).toBeGreaterThan(0);
      expect(d.reduce((a, x) => a + x, 0) / d.length).toBeLessThanOrEqual(avg);
      expect(Math.max(...d)).toBeLessThanOrEqual(max);
    });
});

// WAS @ MIN, Dec 26 2026 (screenshot): receivers projected under one catch, where Unabated sits above the chance of a catch
describe("Unabated parity on very low receiving lines", () => {
  const LOW: [string, string, number, number, number, string][] = [["A", "WR", 9, 0.7, 0.5, "-138"], ["A", "WR", 9, 0.7, 5.5, "+117"], ["B", "TE", 8, 0.7, 0.5, "-117"], ["B", "TE", 8, 0.7, 4.5, "+117"]];
  const { lines } = runAudit(["sport,market,player,position,team,proj_1_label,proj_1,proj_2_label,proj_2,line,fair_over", ...LOW.map(([n, pos, y, r, l, o]) => `NFL,Receiving Yards,${n},${pos},MIN,Yds,${y},Rec,${r},${l},${o}`)].join("\n"), DEFAULT_SIM_SETTINGS);
  it("is within a point", () => { expect(lines).toHaveLength(4); for (const l of lines) expect(Math.abs(l.diff!)).toBeLessThanOrEqual(1); });
  it("never raises the over as the line rises", () => {
    for (const pos of ["WR", "TE"]) {
      const m = buildModel("NFL", MARKET_BY_KEY.rec_yds, { rec_yds: 9, rec: 0.7 }, {}, DEFAULT_SIM_SETTINGS, "", pos)!;
      for (let l = 0.5; l < 60; l++) expect(m.at(l + 1).over).toBeLessThanOrEqual(m.at(l).over);
    }
  });
});
