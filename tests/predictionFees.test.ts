import { describe, it, expect } from "vitest";
import { exchangePayout, parseContractPrice, parsePrice, predictionPayout, writePrice } from "../src/lib/predictionFees";

describe("prediction market payout", () => {
  it("Kalshi: 100 contracts at 50¢ carry a $1.75 fee", () => {
    const r = predictionPayout("kalshi", 51.75, 0.5)!;
    expect(r.contracts).toBe(100);
    expect(r.fee).toBeCloseTo(1.75, 9);
    expect(r.win).toBeCloseTo(48.25, 9);
  });
  it("Polymarket: 100 contracts at 50¢ carry a $2.75 fee", () => {
    const r = predictionPayout("polymarket", 52.75, 0.5)!;
    expect(r.contracts).toBe(100);
    expect(r.fee).toBeCloseTo(2.75, 9);
  });
  it("rounds Kalshi up and Polymarket to the nearest cent", () => {
    expect(predictionPayout("kalshi", 0.12, 0.1)!.fee).toBe(0.01); // 0.63¢
    expect(predictionPayout("polymarket", 0.04, 0.03)!.fee).toBe(0); // 0.32¢
  });
  it("never spends more than the budget, and one more contract would", () => {
    for (const m of ["kalshi", "polymarket"] as const)
      for (const budget of [1, 7.35, 30, 250])
        for (let c = 1; c < 100; c++) {
          const r = predictionPayout(m, budget, c / 100);
          if (!r) continue;
          expect(r.cost).toBeLessThanOrEqual(budget + 1e-6);
          expect(r.cost + c / 100 + r.fee / r.contracts).toBeGreaterThan(budget - 0.02);
          expect(r.win + r.cost).toBeCloseTo(r.contracts, 6);
        }
  });
  it("is null when the budget can't buy a contract", () => {
    expect(predictionPayout("kalshi", 0.3, 0.49)).toBeNull();
    expect(predictionPayout("kalshi", 0, 0.49)).toBeNull();
    expect(predictionPayout("kalshi", 30, 1)).toBeNull();
  });
  it("reads 49, 49¢ and 0.49", () => {
    for (const s of ["49", "49¢", "0.49", "$0.49"]) expect(parseContractPrice(s)).toBeCloseTo(0.49, 9);
    for (const s of ["", "100", "0", "abc", "-5"]) expect(parseContractPrice(s)).toBeNull();
  });
});

describe("exchange payout", () => {
  it("Novig: 100 pregame contracts at even odds carry a $0.75 fee", () => {
    const r = exchangePayout("novig", 50.75, 2)!;
    expect(r.fee).toBeCloseTo(0.75, 9);
    expect(r.win).toBeCloseTo(49.25, 9);
  });
  it("ProphetX: 2% comes out of the winnings", () => {
    const r = exchangePayout("prophetx", 100, 2)!;
    expect(r.fee).toBeCloseTo(2, 9);
    expect(r.win).toBeCloseTo(98, 9);
  });
  it("is null without an amount or odds", () => {
    expect(exchangePayout("novig", 0, 2)).toBeNull();
    expect(exchangePayout("prophetx", 30, 1)).toBeNull();
  });
});

describe("price formats", () => {
  it("reads the same price as American, percent and decimal", () => {
    expect(parsePrice("150", "american")).toBeCloseTo(2.5, 9);
    expect(parsePrice("40", "percent")).toBeCloseTo(2.5, 9);
    expect(parsePrice("40%", "percent")).toBeCloseTo(2.5, 9);
    expect(parsePrice("0.40", "decimal")).toBeCloseTo(2.5, 9);
    expect(parsePrice("2.5", "decimal")).toBeCloseTo(2.5, 9);
  });
  it("rejects prices that can't exist", () => {
    for (const [s, f] of [["50", "american"], ["0", "percent"], ["100", "percent"], ["1", "decimal"], ["", "decimal"], ["-0.4", "decimal"]] as const) expect(parsePrice(s, f)).toBeNull();
  });
  it("keeps American odds when switching formats and back", () => {
    for (const o of ["104", "-110", "-250", "300", "900"])
      for (const f of ["percent", "decimal"] as const)
        expect(writePrice(parsePrice(writePrice(parsePrice(o, "american")!, f), f)!, "american")).toBe(o);
  });
});
