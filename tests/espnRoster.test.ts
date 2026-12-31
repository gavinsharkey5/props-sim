import { afterEach, describe, expect, it, vi } from "vitest";
import { espnRoster } from "../src/lib/data/espn";

afterEach(() => vi.unstubAllGlobals());

describe("ESPN roster", () => {
  it("asks for more than ESPN's default 100 players, so big college teams aren't cut off", async () => {
    const squad = Array.from({ length: 113 }, (_, i) => ({ id: String(i), fullName: `Player ${i}`, position: { abbreviation: "QB" } }));
    vi.stubGlobal("fetch", async (url: string) => {
      const limit = Number(new URL(url).searchParams.get("limit") ?? 100);
      return { ok: true, json: async () => ({ athletes: [{ items: squad.slice(0, limit) }] }) };
    });
    expect(await espnRoster("CFB", "142")).toHaveLength(113);
  });
});
