import { describe, expect, it } from "vitest";
import { buildParlays, DEFAULT_PARLAY } from "@/components/ParlayBoard";
import type { EvalProp } from "@/lib/evaluate";

const leg = (id: string, game: string, books: { book: string; over: number; p: number }[]) => ({
  market: { key: "anytime_td" }, prop: { alt: false }, player: { id, name: id, pos: "WR" }, team: { id: `t${id}` }, opp: { id: "o" },
  game: { id: game, homeId: "h" },
  books: books.map((b) => ({ book: b.book, line: 0.5, over: b.over, pOver: b.p, edgeOver: b.p * (b.over > 0 ? b.over / 100 + 1 : 100 / -b.over + 1) - 1 })),
}) as unknown as EvalProp;

describe("ATD parlays", () => {
  const evals = [
    leg("A", "g1", [{ book: "draftkings", over: 200, p: 0.4 }, { book: "fanduel", over: 180, p: 0.4 }]),
    leg("B", "g2", [{ book: "draftkings", over: 150, p: 0.45 }, { book: "kalshi", over: 300, p: 0.45 }]),
    leg("C", "g1", [{ book: "draftkings", over: 300, p: 0.3 }]),
  ];
  it("prices a 2-leg parlay at one book", () => {
    const out = buildParlays(evals, ["draftkings", "fanduel", "kalshi"], { ...DEFAULT_PARLAY, minEv: 0, minHit: 0 });
    const ab = out.find((x) => x.legs.map((l) => l.e.player.id).sort().join() === "A,B")!;
    expect(ab.book).toBe("draftkings");
    expect(ab.p).toBeCloseTo(0.18, 6);
    expect(ab.dec).toBeCloseTo(3 * 2.5, 6);
    expect(ab.ev).toBeCloseTo(0.18 * 7.5 - 1, 6);
  });
  it("skips exchanges and same-game pairs by default", () => {
    const out = buildParlays(evals, ["draftkings", "fanduel", "kalshi"], { ...DEFAULT_PARLAY, minEv: 0, minHit: 0 });
    expect(out.some((x) => x.book === "kalshi")).toBe(false);
    expect(out.some((x) => x.sameGame)).toBe(false);
    const sg = buildParlays(evals, ["draftkings"], { ...DEFAULT_PARLAY, minEv: 0, minHit: 0, sameGame: true });
    expect(sg.some((x) => x.sameGame)).toBe(true);
  });
});

describe("ladder parlays", () => {
  it("builds 4-leg parlays, one leg per player", async () => {
    const { combineParlays, DEFAULT_LADDER_PARLAY } = await import("@/components/ParlayBoard");
    const mk = (id: string, game: string, p: number, odds: number) => ({
      e: { player: { id }, game: { id: game } } as unknown as EvalProp, label: `o50.5 ${id}`, book: "draftkings", odds, p,
      edge: p * (odds > 0 ? odds / 100 + 1 : 100 / -odds + 1) - 1,
    });
    const pool = [mk("A", "g1", 0.6, 100), mk("A", "g1", 0.45, 160), mk("B", "g2", 0.55, 110), mk("C", "g3", 0.5, 130), mk("D", "g4", 0.5, 125), mk("E", "g5", 0.4, 180)];
    const out = combineParlays(pool, ["draftkings"], { ...DEFAULT_LADDER_PARLAY, legs: 4, minHit: 0, minEv: 0 });
    expect(out.length).toBeGreaterThan(0);
    for (const x of out) {
      expect(x.legs).toHaveLength(4);
      expect(new Set(x.legs.map((l) => l.e.player.id)).size).toBe(4);
      expect(x.p).toBeCloseTo(x.legs.reduce((a, l) => a * l.p, 1), 9);
    }
  });
});

describe("NFL stars", () => {
  it("matches names loosely", async () => {
    const { isNflStar } = await import("@/lib/stars");
    expect(isNflStar("Ja'Marr Chase")).toBe(true);
    expect(isNflStar("JaMarr Chase")).toBe(true);
    expect(isNflStar("Kenneth Walker III")).toBe(true);
    expect(isNflStar("Mark Andrews")).toBe(false);
    expect(isNflStar("Rhamondre Stevenson")).toBe(false);
  });
});
