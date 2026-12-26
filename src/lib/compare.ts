import { MARKET_BY_KEY, type MarketDef } from "./markets";
import { americanToProb } from "./odds";
import { posGroup } from "./positions";
import { BOOKS, type Player, type Prop } from "./types";

/** Only players of the same type can be compared, so both sides have the same markets. Receivers and tight ends share a type. */
export type CompareType = "QB" | "RB" | "REC";
export const COMPARE_TYPE_LABEL: Record<CompareType, string> = { QB: "quarterbacks", RB: "running backs", REC: "receivers and tight ends" };

/** pass_att is hidden everywhere else (Unabated can't sim it). Compare shows lines and prices only, never an edge, so it is safe here. */
export const COMPARE_MARKETS: Record<CompareType, string[]> = {
  QB: ["pass_cmp", "pass_att", "pass_yds", "pass_td"],
  RB: ["rush_att", "rush_yds", "anytime_td"],
  REC: ["rec", "rec_yds", "anytime_td"],
};
const YARDS: Record<CompareType, string> = { QB: "pass_yds", RB: "rush_yds", REC: "rec_yds" };

export function compareType(p: Player | undefined): CompareType | null {
  const g = p && posGroup("NFL", p.pos);
  return g === "QB" || g === "RB" ? g : g === "WR" || g === "TE" ? "REC" : null;
}

/** Same order as the saved past lines (nflLines.ts), then every other book. */
const FIRST = ["fanduel", "draftkings", "betmgm", "caesars"];
const BOOK_ORDER = [...FIRST, ...BOOKS.map((b) => b.key).filter((k) => !FIRST.includes(k))];

export interface Quote { line: number; over: number | null }
export type Higher = "a" | "b" | null;
export interface CompareRow { book: string; a: Quote | null; b: Quote | null; higher: Higher }
export interface CompareMarket { market: MarketDef; a: Quote | null; b: Quote | null; higher: Higher; books: CompareRow[] }

/** Who the market rates higher: the bigger line, or on the same line (and for yes/no markets) the likelier over. */
export function higher(a: Quote | null, b: Quote | null): Higher {
  if (!a || !b) return null;
  if (a.line !== b.line) return a.line > b.line ? "a" : "b";
  if (a.over == null || b.over == null || a.over === b.over) return null;
  const pa = americanToProb(a.over), pb = americanToProb(b.over);
  return pa === pb ? null : pa > pb ? "a" : "b"; // +100 and -100 are the same price
}

/** Each book's quote. A book posting several lines counts at the main line, else at its line closest to it. */
function quotesByBook(prop: Prop | undefined): Map<string, Quote> {
  const out = new Map<string, Quote>();
  if (!prop) return out;
  const gap = (q: Quote) => Math.abs(q.line - prop.line);
  for (const b of prop.books) {
    if (b.over == null) continue;
    const cur = out.get(b.book);
    if (!cur || gap(b) < gap(cur)) out.set(b.book, { line: b.line, over: b.over });
  }
  return out;
}

/** Main props by `player:market`. */
export function mainProps(props: Prop[]): Map<string, Prop> {
  const out = new Map<string, Prop>();
  for (const p of props) if (!p.alt) out.set(`${p.playerId}:${p.market}`, p);
  return out;
}

export function comparePlayers(main: Map<string, Prop>, type: CompareType, aId: string | undefined, bId: string | undefined): CompareMarket[] {
  return COMPARE_MARKETS[type].map((key) => {
    const pa = main.get(`${aId}:${key}`), pb = main.get(`${bId}:${key}`);
    const qa = quotesByBook(pa), qb = quotesByBook(pb);
    const atMain = (p: Prop | undefined, q: Map<string, Quote>, book: string) => !!p && q.get(book)?.line === p.line;
    // price both players at the same book when one has both, so a tie on the line isn't decided by which book was used
    const shared = BOOK_ORDER.find((k) => atMain(pa, qa, k) && atMain(pb, qb, k));
    const headline = (p: Prop | undefined, q: Map<string, Quote>): Quote | null => {
      if (!p) return null;
      const book = shared ?? BOOK_ORDER.find((k) => atMain(p, q, k));
      return { line: p.line, over: book ? q.get(book)!.over : null };
    };
    const a = headline(pa, qa), b = headline(pb, qb);
    const books = BOOK_ORDER.filter((k) => qa.has(k) || qb.has(k)).map((book) => {
      const x = qa.get(book) ?? null, y = qb.get(book) ?? null;
      return { book, a: x, b: y, higher: higher(x, y) };
    });
    return { market: MARKET_BY_KEY[key], a, b, higher: higher(a, b), books };
  });
}

/** The best over price at a player's main line, and the book that has it. Ties go to the first book in the usual order. */
export function bestOver(r: CompareMarket, side: "a" | "b"): (Quote & { book: string }) | null {
  let best: (Quote & { book: string }) | null = null;
  for (const x of r.books) {
    const q = x[side];
    if (q?.over == null || q.line !== r[side]?.line) continue;
    if (!best || q.over > best.over!) best = { ...q, book: x.book };
  }
  return best;
}

/** Players with at least one line to compare, biggest yardage line first. */
export function comparablePlayers(players: Record<string, Player>, main: Map<string, Prop>): Player[] {
  const yards = (p: Player) => main.get(`${p.id}:${YARDS[compareType(p)!]}`)?.line ?? -1;
  return Object.values(players)
    .filter((p) => { const t = compareType(p); return !!t && COMPARE_MARKETS[t].some((k) => main.has(`${p.id}:${k}`)); })
    .sort((x, y) => yards(y) - yards(x) || x.name.localeCompare(y.name));
}
