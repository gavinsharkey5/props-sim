import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { capStake, cleanLimits, withLimit, type BetLimits } from "@/lib/betLimits";
import { stakeFor } from "@/components/edges/common";
import type { EdgeOpp } from "@/lib/edges";
import { DEFAULT_SETTINGS } from "@/store/app";

const mine: BetLimits = { NBA: { fanatics: 10, hardrock: 10 } };
const opp = (sport: string, book: string) => ({ e: { player: { sport }, market: { key: "points" } }, side: "over", odds: -110, edge: 0.3, kelly: 0.05, book }) as unknown as EdgeOpp;

describe("bet limits", () => {
  it("lowers a stake only at that book, in that sport, and never raises one", () => {
    expect(capStake(20, mine, "NBA", "fanatics")).toEqual({ amt: 10, max: true });
    expect(capStake(20, mine, "NBA", "fanduel")).toEqual({ amt: 20, max: false });
    expect(capStake(30, mine, "NFL", "fanatics")).toEqual({ amt: 30, max: false });
    expect(capStake(7.5, mine, "NBA", "hardrock")).toEqual({ amt: 7.5, max: false });
    expect(capStake(20, undefined, "NBA", "fanatics")).toEqual({ amt: 20, max: false });
  });
  it("bet slip stakes follow them, flat and Kelly", () => {
    const s = { ...DEFAULT_SETTINGS, betLimits: mine };
    expect([stakeFor(opp("NBA", "hardrock"), s), stakeFor(opp("NBA", "fanduel"), s), stakeFor(opp("NFL", "hardrock"), s)]).toEqual([10, 20, 30]);
    expect([stakeFor(opp("NBA", "hardrock"), { ...s, stakeMode: "kelly" }), stakeFor(opp("NBA", "fanduel"), { ...s, stakeMode: "kelly" })]).toEqual([10, 50]);
  });
  it("sets one and clears one", () => {
    expect(withLimit(mine, "NFL", "fanatics", 25)).toEqual({ ...mine, NFL: { fanatics: 25 } });
    expect(withLimit(mine, "NBA", "fanatics", null).NBA).toEqual({ hardrock: 10 });
  });
  it("drops anything that isn't a real book, sport or amount", () => {
    expect(cleanLimits({ NBA: { fanatics: 10, nope: 5, toString: 5, fanduel: -1, hardrock: "10" }, MLB: { fanatics: 1 } })).toEqual({ NBA: { fanatics: 10 } });
    expect([cleanLimits(null), cleanLimits([]), cleanLimits("x")]).toEqual([null, null, null]);
  });
  it("saves them per account", async () => {
    process.env.ARCHIVE_DIR = mkdtempSync(join(tmpdir(), "limits-"));
    vi.resetModules();
    const s = await import("@/lib/account/server");
    expect(await s.loadLimits("me@x.test")).toBeNull();
    await s.saveLimits("me@x.test", mine);
    expect([await s.loadLimits("me@x.test"), await s.loadLimits("them@x.test")]).toEqual([mine, null]);
    await s.saveLimits("me@x.test", {});
    expect(await s.loadLimits("me@x.test")).toEqual({});
    delete process.env.ARCHIVE_DIR;
  });
});
