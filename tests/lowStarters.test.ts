import { describe, expect, it } from "vitest";
import { lowStarters, lowStarterText, lowStarterTip } from "@/lib/lowStarters";
import type { SlateBase } from "@/lib/data/provider";
import type { ResolvedProj } from "@/lib/projections";

const five = ["DeAndre Jordan", "Zion Williamson", "Jalen Green", "Jeremiah Fears", "Michael Porter"];
const NOW = Date.parse("2026-12-29T00:10:00Z"); // 7:10 PM ET, half an hour before tip
const slate = (sport = "NBA") => ({
  sport, games: [{ id: "g1", homeId: "t", awayId: "n", start: "2026-12-29T00:40:00Z" }, { id: "g2", homeId: "n", awayId: "t", start: "2026-12-30T00:00:00Z" }], teams: { n: { abbr: "NOP" }, t: { abbr: "TOR" } },
  players: Object.fromEntries([...["DeAndre Jordan", "Zion Williamson", "Jalen Green", "Jeremiah Fears", "Michael Porter Jr.", "Yves Missi"].map((name, i) => [`p${i}`, { id: `p${i}`, name, teamId: "n" }]), ["t0", { id: "t0", name: "RJ Barrett", teamId: "t" }]]),
}) as unknown as SlateBase;
const proj = (jordan: number) => Object.fromEntries([jordan, 29, 22, 25, 26, 11].map((pts, i) => [`p${i}`, { values: { pts }, sds: {} } as ResolvedProj]));
const lineup = (confirmed = true) => ({ NOP: { confirmed, starters: five }, TOR: { confirmed, starters: ["RJ Barrett", "A", "B", "C", "D"] } });

describe("Plays warning for starters at bench minutes", () => {
  it("names the starter for tonight's game only, not the team's next one", () => expect(lowStarters(slate(), proj(6.4), lineup(), NOW)).toEqual({ "g1|NOP": { confirmed: true, names: ["DeAndre Jordan"], team: "NOP" } }));
  it("clears once the projections catch up", () => expect(lowStarters(slate(), proj(10.8), lineup(), NOW)).toEqual({}));
  it("catches a starter missing from the file", () => {
    const p = proj(6.4); delete p.p0;
    expect(lowStarters(slate(), p, lineup(), NOW)["g1|NOP"].names).toEqual(["DeAndre Jordan"]);
  });
  it("stops at tip", () => expect(lowStarters(slate(), proj(6.4), lineup(), NOW + 31 * 60_000)).toEqual({}));
  it("skips a team the file doesn't cover", () => {
    const p = proj(10.8); expect(Object.keys(lowStarters(slate(), p, lineup(), NOW))).toEqual([]);
  });
  it("is NBA only", () => expect(lowStarters(slate("NFL"), proj(6.4), lineup(), NOW)).toEqual({}));
  it("warns about the starter's unders and his teammates' overs", () => {
    const l = { confirmed: true, names: ["DeAndre Jordan"] };
    expect(lowStarterTip(l, "DeAndre Jordan")).toBe("DeAndre Jordan is starting, but his projection is low. Watch out for his unders.");
    expect(lowStarterTip(l, "Yves Missi")).toBe("DeAndre Jordan starting, low projection. Yves Missi may be projected too high. Watch out for his overs.");
  });
  it("says whether the lineup is confirmed", () => {
    expect(lowStarterText({ confirmed: true, names: ["DeAndre Jordan"] })).toBe("DeAndre Jordan starting, low projection");
    expect(lowStarterText({ confirmed: false, names: ["A", "B"] })).toBe("A, B expected to start, low projection");
  });
});
