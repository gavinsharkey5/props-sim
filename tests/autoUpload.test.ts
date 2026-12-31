import { describe, expect, it } from "vitest";
import { agoText, isAutoFile, uploadInfo } from "@/lib/autoUpload";
import { parseArchiveFileName } from "@/lib/archive/format";

const AUTO = "projections-nba (12-31-2026, 5-49 PM) auto.csv", HAND = "projections-nba (12-31-2026, 5-52 PM).csv";
const f = (id: string, h: string, fileName: string, sport: "NBA" | "NFL" = "NBA") => ({ id, sport, createdAt: `2026-12-31T${h}:00.000Z`, fileName });

describe("automatic uploads", () => {
  it("knows the scheduled run's files by name, and still reads their time", () => {
    expect(isAutoFile(AUTO)).toBe(true);
    expect(isAutoFile(HAND)).toBe(false);
    expect(isAutoFile("my auto projections.csv")).toBe(false);
    expect(isAutoFile(undefined)).toBe(false);
    expect(parseArchiveFileName(AUTO)?.date).toEqual(new Date(2026, 11, 31, 17, 49));
  });
  it("tells an automatic file from one uploaded by hand after it", () => {
    const sets = [f("a", "18:00", AUTO), f("b", "22:49", AUTO), f("c", "22:52", HAND), f("n", "23:00", HAND, "NFL")];
    const all = () => true;
    expect(uploadInfo(sets, "b", "NBA", all).using).toEqual({ at: sets[1].createdAt, auto: true, blend: false });
    const hand = uploadInfo(sets, "c", "NBA", all);
    expect(hand.using?.auto).toBe(false);
    expect(hand.auto).toEqual([sets[1].createdAt, sets[0].createdAt]);
    expect(uploadInfo(sets, null, "NBA", all).using).toBeNull();
    expect(uploadInfo(sets, "b", "NBA", () => false)).toEqual({ using: null, auto: [] });
  });
  it("says how long ago", () => {
    const at = "2026-12-31T20:00:00.000Z", now = Date.parse(at);
    expect([20e3, 12 * 60e3, 130 * 60e3].map((d) => agoText(at, now + d))).toEqual(["just now", "12 min ago", "2 hr ago"]);
  });
});
