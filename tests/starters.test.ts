import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { depthStarters, startsHalf } from "../src/lib/data/starters";

describe("starters for the injury bar", () => {
  it("takes the first player at each spot on the depth chart", () => {
    const at = (...ids: string[]) => ({ athletes: ids.map((id) => ({ id })) });
    expect(depthStarters("NBA", { depthchart: [{ positions: { pg: at("a", "b"), c: at("c") } }] })).toEqual(["a", "c"]);
    expect(depthStarters("NBA", null)).toEqual([]);
  });
  it("counts an NBA player who started half his games", () => {
    const s = (gamesPlayed: number, gamesStarted: number) => ({ splits: { categories: [{ stats: [{ name: "gamesPlayed", value: gamesPlayed }, { name: "gamesStarted", value: gamesStarted }] }] } });
    expect([startsHalf(s(15, 15)), startsHalf(s(24, 9)), startsHalf(s(0, 0)), startsHalf(null)]).toEqual([true, false, false, false]);
  });
});
