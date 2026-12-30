import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { mergeAccount, missingSets, pruneAccount, type AccountSets, type LocalSets } from "@/lib/account/sync";
import type { ProjectionSet } from "@/store/app";

const set = (id: string, hour: number, o: Partial<ProjectionSet> = {}): ProjectionSet =>
  ({ id, name: id, sport: "NBA", createdAt: `2026-12-30T${String(hour).padStart(2, "0")}:00:00.000Z`, rows: [{ playerId: "p", name: "P", team: "BOS", values: { pts: 20 }, sds: {} }], ...o });
const at = (hour: number) => `2026-12-30T${String(hour).padStart(2, "0")}:30:00.000Z`;
const remote = (sets: ProjectionSet[], id: string | null, when: string): AccountSets => ({ sets: sets.map(({ id, sport, name, createdAt }) => ({ id, sport, name, createdAt })), active: { NBA: { id, at: when } } });
const today = (iso: string) => iso.startsWith("2026-12-30");
const empty: LocalSets = { projectionSets: [], activeSet: {} };

describe("projection files follow the account", () => {
  it("a phone gets the computer's upload and uses it", () => {
    const r = remote([set("a", 12)], "a", at(12));
    expect(missingSets(empty, r, today)).toEqual(["a"]);
    const m = mergeAccount(empty, r, "me", [set("a", 12)], today);
    expect([m.activeSet.NBA, m.projectionSets[0].synced, missingSets(m, r, today)]).toEqual(["a", true, []]);
  });
  it("waits for a file that didn't download, and never brings back yesterday's", () => {
    const r = remote([set("a", 12)], "a", at(12));
    const m = mergeAccount(empty, r, "me", [], today);
    expect([m.activeSet.NBA, m.activeAt?.NBA]).toEqual([undefined, undefined]);
    expect(missingSets(empty, remote([set("old", 1, { createdAt: "2026-12-29T12:00:00.000Z" })], "old", at(1)), today)).toEqual([]);
  });
  it("the newest choice wins, and an older one already applied is not repeated", () => {
    const local: LocalSets = { projectionSets: [set("a", 12, { synced: true }), set("b", 13, { synced: true })], activeSet: { NBA: "b" }, activeAt: { NBA: at(13) }, syncedAs: "me" };
    const sets = local.projectionSets;
    expect(mergeAccount(local, remote(sets, "a", at(12)), "me", [], today).activeSet.NBA).toBe("b");
    expect(mergeAccount(local, remote(sets, "a", at(14)), "me", [], today).activeSet.NBA).toBe("a");
    expect(mergeAccount(local, remote(sets, null, at(14)), "me", [], today).activeSet.NBA).toBe(null);
  });
  it("a file deleted elsewhere goes away; one that hasn't been sent yet stays in use", () => {
    const local: LocalSets = { projectionSets: [set("a", 12, { synced: true }), set("new", 15)], activeSet: { NBA: "new" }, syncedAs: "me" };
    const m = mergeAccount(local, remote([], null, at(14)), "me", [], today);
    expect([m.projectionSets.map((s) => s.id), m.activeSet.NBA]).toEqual([["new"], "new"]);
  });
  it("signing in to another account swaps the files", () => {
    const local: LocalSets = { projectionSets: [set("a", 12, { synced: true })], activeSet: { NBA: "a" }, activeAt: { NBA: at(20) }, syncedAs: "me" };
    const m = mergeAccount(local, remote([set("z", 10)], "z", at(10)), "them", [set("z", 10)], today);
    expect([m.projectionSets.map((s) => s.id), m.activeSet.NBA]).toEqual([["z"], "z"]);
  });
  it("keeps unchanged files as they are, so the board doesn't recalculate", () => {
    const a = set("a", 12, { synced: true });
    expect(mergeAccount({ projectionSets: [a], activeSet: { NBA: "a" }, syncedAs: "me" }, remote([a], "a", at(12)), "me", [], today).projectionSets[0]).toBe(a);
  });
  it("drops files after two days", () => {
    const r = remote([set("a", 12), set("b", 12, { createdAt: "2026-12-27T12:00:00.000Z" })], "a", at(12));
    expect(pruneAccount(r, Date.parse(at(13))).dropped).toEqual(["b"]);
  });
  it("keeps accounts apart on the server", async () => {
    process.env.ARCHIVE_DIR = mkdtempSync(join(tmpdir(), "acct-"));
    vi.resetModules();
    const s = await import("@/lib/account/server");
    const now = new Date(at(13));
    await s.saveAccountSet("me@x.test", set("a", 12), true, now);
    expect((await s.loadAccount("me@x.test")).active.NBA?.id).toBe("a");
    expect((await s.loadAccount("them@x.test")).sets).toEqual([]);
    expect(await s.loadAccountSet("them@x.test", "a")).toBeNull();
    expect((await s.chooseAccountSet("me@x.test", "NBA", "nope", now)).active.NBA?.id).toBe("a");
    expect(await s.removeAccountSet("me@x.test", "a", now)).toEqual({ sets: [], active: { NBA: { id: null, at: now.toISOString() } } });
    delete process.env.ARCHIVE_DIR;
  });
});
