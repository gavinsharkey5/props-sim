import { betterQuote } from "./bookPrice";
import { americanToProb } from "./odds";
import type { BookGameLine, Game, LinePair } from "./types";

type Books = { markets: { key: string; outcomes: { name: string; point?: number }[] }[] }[];

/** The home spread and the total, each from the first book that has it. No book has it: spread null, total 0. */
export function linesFrom(books: Books | undefined, homeTeam: string): Pick<Game, "spread" | "total"> {
  const first = (key: string, team?: string) => {
    for (const b of books ?? []) {
      const point = b.markets.find((m) => m.key === key)?.outcomes.find((o) => !team || o.name === team)?.point;
      if (point != null) return point;
    }
    return null;
  };
  return { spread: first("spreads", homeTeam), total: first("totals") ?? 0 };
}

/** The spread as people say it: the favorite and its number, or a pick'em. Null when no book has posted one. */
export function favorite(g: Pick<Game, "spread" | "total">): { side: "home" | "away" | null; text: string } | null {
  if (g.spread == null || (!g.spread && !g.total)) return null; // odds saved before spreads could be null have 0 for both
  if (!g.spread) return { side: null, text: "PK" };
  return { side: g.spread < 0 ? "home" : "away", text: `-${Math.abs(g.spread)}` };
}

interface FeedOutcome { name: string; price: number; point?: number; bet_limit?: number | null }
type FeedBooks = { key: string; last_update?: string; markets: { key: string; last_update?: string; outcomes: FeedOutcome[] }[] }[];

/**
 * Every book's moneyline, spread and total for one game. Exchanges can post several spreads or totals: each keeps the one
 * priced closest to even on both sides, with the best price that has money behind it.
 */
export function bookLinesFrom(books: FeedBooks | undefined, home: string, away: string, keys: Record<string, string>, fee: (book: string, american: number) => number): BookGameLine[] {
  const out: BookGameLine[] = [];
  for (const bm of books ?? []) {
    const book = keys[bm.key];
    if (!book) continue;
    const row: BookGameLine = { book, updated: bm.markets[0]?.last_update ?? bm.last_update };
    for (const m of bm.markets) {
      const by = new Map<number, LinePair>();
      for (const o of m.outcomes) {
        const first = m.key === "totals" ? o.name === "Over" : o.name === away;
        if ((!first && o.name !== (m.key === "totals" ? "Under" : home)) || o.price <= -10000) continue; // a draw, or a placeholder price
        if (m.key !== "h2h" && o.point == null) continue;
        const point = m.key === "h2h" ? 0 : m.key === "spreads" && first ? 0 - o.point! : o.point!;
        const pair = by.get(point) ?? { a: null, b: null };
        by.set(point, pair);
        const next = { price: fee(book, o.price), money: o.bet_limit ?? undefined };
        const cur = first ? pair.a : pair.b;
        if (!betterQuote(cur == null ? null : { price: cur, money: first ? pair.aMoney : pair.bMoney }, next)) continue;
        if (first) { pair.a = next.price; pair.aMoney = next.money; } else { pair.b = next.price; pair.bMoney = next.money; }
      }
      const best = [...by].sort(([, x], [, y]) => uneven(x) - uneven(y))[0];
      if (!best) continue;
      if (m.key === "h2h") row.ml = best[1];
      else if (m.key === "spreads") row.spread = { point: best[0], ...best[1] };
      else if (m.key === "totals") row.total = { point: best[0], ...best[1] };
    }
    if (row.ml || row.spread || row.total) out.push(row);
  }
  return out;
}

/** How far apart the two sides are priced. A line with only one side comes last. */
const uneven = (p: LinePair) => (p.a == null || p.b == null ? 9 : Math.abs(americanToProb(p.a) - americanToProb(p.b)));

/** Games without their book prices, and those prices by game. */
export function splitLines(games: Game[]): { games: Game[]; gameLines: Record<string, BookGameLine[]> } {
  const gameLines: Record<string, BookGameLine[]> = {};
  return { games: games.map(({ lines, ...g }) => { if (lines?.length) gameLines[g.id] = lines; return g; }), gameLines };
}

export interface GamePrice { book: string; odds: number; money?: number }
export interface ShownLine { point: number | null; a?: GamePrice; b?: GamePrice }

/**
 * The spread, moneyline and total to show for a game, each side at its best price. The spread and total are the ones most of
 * these books post (the most evenly priced on a tie), and only books at that number count, so both sides are always the same bet.
 */
export function shownLines(lines: BookGameLine[] | undefined, books: string[], minMoney: number): Record<"spread" | "ml" | "total", ShownLine> {
  const mine = (lines ?? []).filter((l) => books.includes(l.book));
  const side = (rows: (LinePair & { book: string })[], k: "a" | "b") => {
    let best: GamePrice | undefined;
    for (const r of rows) {
      const odds = r[k], money = k === "a" ? r.aMoney : r.bMoney;
      if (odds != null && !(money != null && money < minMoney) && (!best || odds > best.odds)) best = { book: r.book, odds, money };
    }
    return best;
  };
  const pick = (key: "spread" | "total"): ShownLine => {
    const by = new Map<number, (LinePair & { book: string })[]>();
    for (const l of mine) {
      const p = l[key];
      if (p) by.set(p.point, [...(by.get(p.point) ?? []), { ...p, book: l.book }]);
    }
    const shown = [...by].map(([point, rows]) => ({ point, n: rows.length, gap: Math.min(...rows.map(uneven)), a: side(rows, "a"), b: side(rows, "b") }))
      .filter((x) => x.a || x.b).sort((x, y) => y.n - x.n || x.gap - y.gap)[0];
    return shown ? { point: shown.point, a: shown.a, b: shown.b } : { point: null };
  };
  const ml = mine.flatMap((l) => (l.ml ? [{ ...l.ml, book: l.book }] : []));
  return { spread: pick("spread"), ml: { point: null, a: side(ml, "a"), b: side(ml, "b") }, total: pick("total") };
}
