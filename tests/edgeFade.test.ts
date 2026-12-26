import { describe, expect, it } from "vitest";
import { edgeFade } from "@/lib/edgeFade";

const green = (edge: number, floor = 0.25) => Number(edgeFade(edge, floor)?.match(/pos\) (\d+)%/)?.[1]);

describe("edgeFade", () => {
  it("goes from amber at 0% to mostly green just under the minimum", () => {
    expect(green(0)).toBe(0);
    expect(green(0.125)).toBe(38);
    expect(green(0.23)).toBe(69);
    expect(green(0.2499)).toBe(75);
  });
  it("scales with the minimum", () => expect(green(0.09, 0.1)).toBe(68));
  it("leaves negative edges, missing edges and edges at the minimum alone", () => {
    for (const e of [-0.01, null, undefined, 0.25, 0.4]) expect(edgeFade(e, 0.25)).toBeUndefined();
    expect(edgeFade(0.1, 0)).toBeUndefined();
  });
});
