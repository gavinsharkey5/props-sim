import { describe, expect, it } from "vitest";
import { LIVE_FOR, POLL, isLive, oddsDue, pulledTime } from "@/lib/oddsAge";

const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m);

describe("odds age", () => {
  it("calls prices live only while they are fresh", () => {
    const pulled = at(30, 8, 8), iso = pulled.toISOString();
    expect(isLive(iso, pulled.getTime() + 60 * 60_000)).toBe(true); // the usual hourly pace
    expect(isLive(iso, pulled.getTime() + LIVE_FOR - 1)).toBe(true);
    expect(isLive(iso, pulled.getTime() + LIVE_FOR)).toBe(false);
    expect(isLive(iso, pulled.getTime() + 8 * 3600_000)).toBe(false);
  });
  it("adds the day when the prices aren't from today", () => {
    const iso = at(29, 20, 8).toISOString(); // a Tuesday
    expect(pulledTime(iso, at(29, 23, 0).getTime())).toBe("8:08 PM");
    expect(pulledTime(iso, at(30, 7, 0).getTime())).toBe("Tue 8:08 PM");
  });
  it("asks for odds once a minute, however many parts of the page want them", () => {
    expect(oddsDue(undefined, 5)).toBe(true);
    expect(oddsDue(1000, 1000 + 2000)).toBe(false);
    expect(oddsDue(1000, 1000 + POLL)).toBe(true);
  });
});
