import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cleanNote } from "../src/lib/data/news";

describe("injury note cleanup", () => {
  it("drops the reporter, keeps the outlet", () => {
    expect(cleanNote("The Lions plan to make Gibbs (ankle) inactive for Sunday's game against the Titans, Tom Pelissero of Netflix reports."))
      .toBe("The Lions plan to make Gibbs (ankle) inactive for Sunday's game against the Titans (Netflix)");
    expect(cleanNote("With D'Andre Swift (knee) expected to miss his first game of the season Sunday against the Dolphins, per Ian Rapoport of NFL Network and Adam Schefter of ESPN, Monangai is expected to start."))
      .toBe("With D'Andre Swift (knee) expected to miss his first game of the season Sunday against the Dolphins, Monangai is expected to start (NFL Network / ESPN)");
    expect(cleanNote("Kent (knee) has been ruled out for Monday's contest at Jacksonville, Mike DeFabo of The Athletic reports.")).toBe("Kent (knee) has been ruled out for Monday's contest at Jacksonville (The Athletic)");
    expect(cleanNote("Tracy (hamstring) was activated from injured reserve Saturday, Dan Salomone of the Giants' official site reports.")).toBe("Tracy (hamstring) was activated from injured reserve Saturday (team site)");
    expect(cleanNote("The Jets didn't activate Cooper (shoulder) from injured reserve Saturday.")).toBe("The Jets didn't activate Cooper (shoulder) from injured reserve Saturday");
  });
});
