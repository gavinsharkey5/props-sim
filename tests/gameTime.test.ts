import { describe, expect, it } from "vitest";
import { fmtGameTime } from "@/components/ui";

describe("game time on the player page", () => {
  const now = new Date(2026, 11, 28, 12, 0);
  const at = (day: number, h: number, m = 0) => fmtGameTime(new Date(2026, 11, day, h, m).toISOString(), now).replace(/\u202f/g, " ");
  it("says Tonight from 5 PM", () => expect(at(28, 22, 40)).toBe("Tonight · Mon, Dec 28 · 10:40 PM"));
  it("says Today before 5 PM", () => expect(at(28, 16, 59)).toBe("Today · Mon, Dec 28 · 4:59 PM"));
  it("shows only the date on other days", () => expect(at(29, 19)).toBe("Tue, Dec 29 · 7:00 PM"));
});
