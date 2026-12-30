import { describe, expect, it } from "vitest";
import { withFee } from "@/lib/data/oddsapi";

describe("prediction market fee in site prices", () => {
  it("adds 0.11 for Polymarket and 0.07 for Kalshi", () => {
    // 50 cents: 0.50 + 0.11 x 0.25 = 0.5275 and 0.50 + 0.07 x 0.25 = 0.5175
    expect(withFee("polymarket", 100)).toBe(-112);
    expect(withFee("kalshi", 100)).toBe(-107);
  });
  it("leaves other books alone", () => {
    expect(withFee("fanduel", 100)).toBe(100);
    expect(withFee("novig", -115)).toBe(-115);
  });
});
