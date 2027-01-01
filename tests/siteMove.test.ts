import { describe, expect, it } from "vitest";
import { destination, firstVisit, isOldHost, pack, safePath, unpack } from "@/lib/siteMove";

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), all: () => Object.fromEntries(m) };
};
const FROM = "https://www.betpropsright.com/";

describe("moving to buildmybetslip.com", () => {
  it("carries saved settings over, and nothing else", () => {
    const old = store({ "propsim-v1": JSON.stringify({ state: { placed: { "José": 1 } } }), "propsim-parlay-slip": "{}", "propsim-owner": "1", other: "x" });
    const now = store();
    expect(unpack(pack(old), FROM, now)).toBe(true);
    expect(now.all()).toEqual({ "propsim-moved": "1", "propsim-v1": old.getItem("propsim-v1"), "propsim-parlay-slip": "{}" });
  });
  it("never replaces what's already saved, or takes data from another site", () => {
    const data = pack(store({ "propsim-v1": "old" }));
    const used = store({ "propsim-v1": "new" });
    expect(unpack(data, FROM, used)).toBe(false);
    expect(used.getItem("propsim-v1")).toBe("new");
    for (const r of ["", "https://evil.com/", "https://betpropsright.com.evil.com/"]) expect(unpack(data, r, store())).toBe(false);
    expect(unpack("garbage!", FROM, store())).toBe(false);
  });
  it("sends a browser that's new to the new address through the old one, once", () => {
    const at = (origin: string, pathname = "/login/password", search = "?token_hash=a&type=invite") => ({ origin, pathname, search });
    const NEW = "https://www.buildmybetslip.com", s = store();
    const url = new URL(firstVisit(at(NEW), () => s)!);
    expect(url.origin + url.pathname).toBe("https://www.betpropsright.com/move");
    expect(destination(url.search)).toBe("/login/password?token_hash=a&type=invite");
    expect(firstVisit(at(NEW), () => s)).toBeNull();
    expect(unpack(pack(store({ "propsim-v1": "old" })), FROM, s)).toBe(true); // asking first doesn't stop the settings arriving
    expect(firstVisit(at(NEW), () => store({ "propsim-v1": "{}" }))).toBeNull();
    expect(firstVisit(at(NEW, "/move"), () => store())).toBeNull();
    for (const o of ["https://www.betpropsright.com", "http://localhost:3000", "https://x.vercel.app"]) expect(firstVisit(at(o), () => store())).toBeNull();
    expect(firstVisit(at(NEW), () => { throw new Error("blocked"); })).toBeNull();
  });
  it("leaves out uploaded projections only when they're too big", () => {
    let seed = 1;
    const noise = Array.from({ length: 400_000 }, () => (seed = (seed * 48271) % 2147483647).toString(36)).join("");
    const main = (projectionSets: unknown[]) => JSON.stringify({ state: { settings: { theme: "slate" }, projectionSets }, version: 15 });
    const small = store(), big = store();
    unpack(pack(store({ "propsim-v1": main([{ id: "a" }]) })), FROM, small);
    unpack(pack(store({ "propsim-v1": main([{ noise }]) })), FROM, big);
    expect(JSON.parse(small.getItem("propsim-v1")!).state.projectionSets).toEqual([{ id: "a" }]);
    expect(JSON.parse(big.getItem("propsim-v1")!)).toEqual({ state: { settings: { theme: "slate" }, projectionSets: [] }, version: 15 });
  });
  it("opens the page that was asked for, only on this site", () => {
    expect(destination("?to=/player/5&x=1")).toBe("/player/5?x=1");
    expect(destination(`?to=${encodeURIComponent("/login/password?token_hash=a&type=invite")}`)).toBe("/login/password?token_hash=a&type=invite");
    for (const bad of [null, "", "//evil.com", "/\\evil.com", "https://evil.com", "/move?to=/"]) expect(safePath(bad)).toBe("/");
    expect(isOldHost("www.betpropsright.com") && isOldHost("betpropsright.com")).toBe(true);
    expect(isOldHost("www.buildmybetslip.com")).toBe(false);
  });
});
