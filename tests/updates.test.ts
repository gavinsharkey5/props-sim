import { describe, expect, it } from "vitest";
import { unseenUpdates, type SiteUpdate } from "@/lib/updates";

const now = Date.parse("2026-12-31T14:00:00Z");
const u = (id: string, hoursAgo: number, more: Partial<SiteUpdate> = {}): SiteUpdate => ({ id, at: new Date(now - hoursAgo * 3600_000).toISOString(), title: "Odds Check Complete", lines: [{ bold: "16 NFL games" }], ...more });
const ids = (l: SiteUpdate[]) => l.map((x) => x.id);

describe("site check pop-ups", () => {
  it("shows the newest first, up to three, without closed or old ones", () => {
    expect(ids(unseenUpdates([u("a", 5), u("b", 1), u("shut", 2), u("old", 73)], ["shut"], now))).toEqual(["b", "a"]);
    expect(ids(unseenUpdates([1, 2, 3, 4].map((h) => u(`${h}`, h)), [], now))).toEqual(["1", "2", "3"]);
  });
  it("skips broken reports instead of breaking the page", () => {
    const bad = [null, {}, u("x", 1, { at: "soon" }), u("y", 1, { lines: [{}] as never })] as SiteUpdate[];
    expect(ids(unseenUpdates([...bad, u("good", 1)], [], now))).toEqual(["good"]);
    expect(unseenUpdates(undefined as never, [], now)).toEqual([]);
  });
  it("only links to pages of this site", () => {
    const link = (href: string) => unseenUpdates([u("a", 1, { link: { href, label: "View" } })], [], now)[0].link?.href;
    expect([link("/odds"), link("https://example.com"), link("//example.com"), link("/\\example.com"), link("javascript:alert(1)")]).toEqual(["/odds", undefined, undefined, undefined, undefined]);
  });
});
