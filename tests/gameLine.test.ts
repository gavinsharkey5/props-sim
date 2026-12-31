import { describe, expect, it } from "vitest";
import { favorite, linesFrom } from "@/lib/gameLine";

const spreads = (home: number) => ({ key: "spreads", outcomes: [{ name: "Away", point: -home }, { name: "Home", point: home }] });
const totals = (n: number) => ({ key: "totals", outcomes: [{ name: "Over", point: n }, { name: "Under", point: n }] });

describe("game spread and total", () => {
  it("takes each from the first book that has it", () => {
    expect(linesFrom([{ markets: [spreads(-3.5), totals(47.5)] }, { markets: [spreads(-4), totals(48)] }], "Home")).toEqual({ spread: -3.5, total: 47.5 });
    expect(linesFrom([{ markets: [totals(47.5)] }, { markets: [spreads(2.5), totals(48)] }], "Home")).toEqual({ spread: 2.5, total: 47.5 });
  });
  it("doesn't call a missing spread a pick'em", () => {
    expect(linesFrom(undefined, "Home")).toEqual({ spread: null, total: 0 });
    expect(favorite({ spread: null, total: 220.5 })).toBeNull();
    expect(favorite({ spread: 0, total: 0 })).toBeNull(); // odds saved the old way
    expect(favorite({ spread: 0, total: 220.5 })).toEqual({ side: null, text: "PK" });
  });
  it("names the favorite", () => {
    expect(favorite({ spread: -3.5, total: 47.5 })).toEqual({ side: "home", text: "-3.5" });
    expect(favorite({ spread: 7, total: 0 })).toEqual({ side: "away", text: "-7" });
  });
});
