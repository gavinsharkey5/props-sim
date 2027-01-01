import { describe, expect, it, vi } from "vitest";
import { MARKET_BY_KEY, isParlayMarket, isCardMarket, isHiddenMarket, marketsFor } from "@/lib/markets";

describe("hidden markets", () => {
  const nfl = marketsFor("NFL");
  it("leaves Pass Attempts and every combo off NFL", () => {
    expect(nfl.some((m) => m.key === "pass_att" || m.model.type === "sum")).toBe(false);
    expect(nfl.map((m) => m.key)).toEqual(expect.arrayContaining(["pass_yds", "pass_cmp", "rush_att", "rec", "anytime_td"]));
  });
  it("keeps them for CFB and keeps NBA combos", () => {
    expect(marketsFor("CFB").map((m) => m.key)).toEqual(expect.arrayContaining(["pass_att", "rush_rec_yds", "pass_rush_yds"]));
    expect(isHiddenMarket("NBA", "pra")).toBe(false);
    expect(MARKET_BY_KEY.pass_att).toBeDefined(); // still priced elsewhere (audit, paper trades)
  });
  it("lists only the main NFL markets on Player Cards, and every CFB and NBA one", () => {
    const main = ["anytime_td", "pass_cmp", "pass_yds", "rec", "rec_yds", "rush_att", "rush_yds"];
    expect(marketsFor("NFL").map((m) => m.key).filter((k) => isCardMarket("NFL", k)).sort()).toEqual(main);
    for (const s of ["CFB", "NBA"] as const) expect(marketsFor(s).every((m) => isCardMarket(s, m.key))).toBe(true);
  });
  it("clears a saved choice of a hidden market", async () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
    const { useApp } = await import("@/store/app");
    const migrate = useApp.persist.getOptions().migrate!;
    const grid = { betTypes: ["pass_att", "rec"], pvBetTypes: ["rush_rec_yds"] };
    expect(await migrate({ sport: "NFL", market: "pass_att", grid }, 12)).toMatchObject({ market: "all", grid: { betTypes: ["rec"], pvBetTypes: [] } });
    expect(await migrate({ sport: "CFB", market: "pass_att", grid }, 12)).toMatchObject({ market: "pass_att", grid });
  });
});

describe("parlay builder markets", () => {
  it("lists five football markets and everything for NBA", () => {
    for (const sp of ["NFL", "CFB"] as const) expect(marketsFor(sp).map((m) => m.key).filter((k) => isParlayMarket(sp, k)).sort()).toEqual(["anytime_td", "pass_yds", "rec", "rec_yds", "rush_yds"]);
    expect(isParlayMarket("NFL", "rec_long")).toBe(false);
    expect(marketsFor("NBA").every((m) => isParlayMarket("NBA", m.key))).toBe(true);
  });
  it("knows when Build is open", async () => {
    const { parlayBuildOpen } = await import("@/components/ParlayBoard");
    expect(parlayBuildOpen({}, "NFL")).toBe(false);
    expect(parlayBuildOpen({ pvMainParlay: { build: true } }, "NFL")).toBe(true);
    expect(parlayBuildOpen({ parlaySource: "atd", pvMainParlay: { build: true } }, "NFL")).toBe(false);
  });
});
