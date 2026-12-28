import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit";
import { MARKET_BY_KEY } from "@/lib/markets";
import { DEFAULT_SIM_SETTINGS, buildModel } from "@/lib/sim";

// Points and points combo lines far from the projection (under 75% or over 120% of it), Dec 26-27 2026
const { lines } = runAudit(readFileSync(new URL("./fixtures/unabated-nba-far-lines.csv", import.meta.url), "utf8"), DEFAULT_SIM_SETTINGS);

describe("NBA points lines far from the projection", () => {
  it("stay within 0.7 points of Unabated, 0.25 on average", () => {
    const d = lines.map((l) => Math.abs(l.diff!));
    expect(d.length).toBeGreaterThan(50);
    expect(Math.max(...d)).toBeLessThanOrEqual(0.7);
    expect(d.reduce((a, x) => a + x, 0) / d.length).toBeLessThanOrEqual(0.25);
  });
  it("shows the plain projection and adds up to 100%", () => {
    for (const [key, means] of [["pts", { pts: 8.7 }], ["pra", { pts: 0.4, reb: 0.2, ast: 0.1 }]] as const) {
      const m = buildModel("NBA", MARKET_BY_KEY[key], means, {}, DEFAULT_SIM_SETTINGS, "", "G")!;
      const total = Object.values(means).reduce((a, x) => a + x, 0), whole = m.at(5);
      expect(m.mean).toBeCloseTo(total, 6);
      expect(whole.over + whole.under + whole.push).toBeCloseTo(1, 6);
      expect(m.hist().every((h) => h.p >= 0)).toBe(true);
    }
  });
  it("leaves a supplied std dev and edited settings alone", () => {
    const own = buildModel("NBA", MARKET_BY_KEY.pts, { pts: 20 }, { pts: 3 }, DEFAULT_SIM_SETTINGS, "", "G")!;
    expect(own.at(30.5).over).toBeLessThan(0.02);
    const stats = { ...DEFAULT_SIM_SETTINGS.stats, "NBA:pts": { ...DEFAULT_SIM_SETTINGS.stats["NBA:pts"], skew: undefined, disp: 6 } };
    const wide = buildModel("NBA", MARKET_BY_KEY.pts, { pts: 20 }, {}, { ...DEFAULT_SIM_SETTINGS, stats }, "", "G")!;
    expect(wide.at(30.5).over).toBeGreaterThan(buildModel("NBA", MARKET_BY_KEY.pts, { pts: 20 }, {}, DEFAULT_SIM_SETTINGS, "", "G")!.at(30.5).over);
  });
});
