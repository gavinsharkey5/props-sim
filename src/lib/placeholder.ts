import { americanToProb } from "./odds";
import { FAR_OFF } from "./compare";

interface OverQuote { book: string; line: number; over: number | null }

/**
 * Exchanges post placeholder prices nobody can really bet (ProphetX -9500 on over 5.5 when over 4.5 is +154 elsewhere).
 * Often no other book has that exact line, so this also looks at easier ones: going over a higher number can't be more
 * likely than going over a lower one. Returns the overs that two or more other books price far less likely at the same
 * line or an easier one. Give it every price for one player and market.
 */
export function placeholderOvers<T extends OverQuote>(quotes: T[]): Set<T> {
  const out = new Set<T>();
  const priced = quotes.filter((q) => q.over != null).map((q) => ({ q, p: americanToProb(q.over!) })).sort((a, b) => a.q.line - b.q.line);
  const low = new Map<string, number>(); // each book's lowest chance at this line or an easier one
  for (let i = 0; i < priced.length; ) {
    let end = i;
    for (; end < priced.length && priced[end].q.line === priced[i].q.line; end++) {
      const { q, p } = priced[end];
      low.set(q.book, Math.min(low.get(q.book) ?? 1, p));
    }
    for (; i < end; i++) {
      const { q, p } = priced[i];
      let against = 0;
      for (const [book, x] of low) if (book !== q.book && p - x >= FAR_OFF) against++;
      if (against >= 2) out.add(q);
    }
  }
  return out;
}
