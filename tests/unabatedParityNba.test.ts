import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit";
import { pricingPos, samePricing } from "@/lib/positions";
import { resolveSet } from "@/lib/projections";
import { DEFAULT_SIM_SETTINGS } from "@/lib/sim";
import type { ProjectionSet } from "@/store/app";

// A sample of the fair prices Unabated showed on Dec 26 2026 (5 games), priced with Unabated's positions.
const csv = readFileSync(new URL("./fixtures/unabated-nba-2026-12-26.csv", import.meta.url), "utf8");
const { lines } = runAudit(csv, DEFAULT_SIM_SETTINGS);

// [market, average gap allowed, largest gap allowed], in percentage points of fair probability
const LIMITS: [string, number, number][] = [
  ["Points", 0.25, 0.5], ["Rebounds", 0.25, 0.5], ["Assists", 0.2, 0.4], ["Three Pointers Made", 0.25, 0.6], ["Blocks", 0.15, 0.7], ["Steals", 0.15, 0.5],
  ["Points Assists", 0.2, 0.5], ["Points and Rebounds", 0.3, 0.7], ["Points Rebounds Assists", 0.3, 0.8], ["Rebounds Assists", 0.3, 0.7],
];

describe("Unabated parity, NBA, Dec 26 2026", () => {
  it("prices every line in the sample", () => expect(lines.every((l) => l.diff != null)).toBe(true));
  for (const [market, avg, max] of LIMITS)
    it(`${market}: average <= ${avg}, worst <= ${max}`, () => {
      const d = lines.filter((l) => l.market === market).map((l) => Math.abs(l.diff!));
      expect(d.length).toBeGreaterThan(0);
      expect(d.reduce((a, x) => a + x, 0) / d.length).toBeLessThanOrEqual(avg);
      expect(Math.max(...d)).toBeLessThanOrEqual(max);
    });
});

describe("NBA pricing position", () => {
  it("uses the projection file's Unabated position over ESPN's", () => {
    expect(pricingPos("NBA", "SF", "F-C")).toBe("F-C"); // e.g. Daniel Gafford
    expect(pricingPos("NBA", "SF", "G")).toBe("G"); // e.g. Cedric Coward
  });
  it("keeps ESPN's when the file has none or a DFS-site one, and for football", () => {
    expect(pricingPos("NBA", "SF")).toBe("SF");
    expect(pricingPos("NBA", "SF", "PF/C")).toBe("SF");
    expect(pricingPos("NBA", "")).toBe("SF");
    expect(pricingPos("NFL", "TE", "F")).toBe("TE");
  });
  it("corrects players whose file position isn't the one Unabated prices with", () => {
    expect(pricingPos("NBA", "SF", "F", "Julius Randle")).toBe("F-C");
    expect(pricingPos("NBA", "SG", "G-F", "Jordan Goodwin")).toBe("G");
    expect(pricingPos("NBA", "SF", "F", "Cooper Flagg")).toBe("F");
    const randle = lines.find((l) => l.player === "Julius Randle" && l.market === "Steals")!;
    expect(Math.abs(randle.diff!)).toBeLessThan(0.3); // priced as F-C; as F it is 2.1 points off
  });
  it("knows which positions price the same", () => {
    expect(samePricing("PG", "G")).toBe(true);
    expect(samePricing("F-C", "C-F")).toBe(true);
    expect(samePricing("F", "F-C")).toBe(false);
    expect(samePricing("G", "G-F")).toBe(false);
  });
  it("carries the position through a loaded projection set", () => {
    const set = { id: "s", name: "s", sport: "NBA", createdAt: "", rows: [{ playerId: "p", name: "Daniel Gafford", team: "DAL", pos: "F-C", values: { reb: 8.18 }, sds: {} }] } as ProjectionSet;
    expect(resolveSet("s", [set]).p.pos).toBe("F-C");
  });
});
