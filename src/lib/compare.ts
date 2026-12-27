import { MARKET_BY_KEY, type MarketDef } from "./markets";
import { americanToProb } from "./odds";
import { posGroup } from "./positions";
import { BOOKS, type BookPrice, type Player, type Prop, type Team } from "./types";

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

/** Letters and digits only, so "aj brown" finds A.J. Brown and a phone's curly apostrophe finds Ja'Marr. */
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

/** Players whose name contains the text, or whose team it names ("BUF", "bills"). */
export function searchPlayers(players: Player[], teams: Record<string, Team>, text: string): Player[] {
  const s = plain(text);
  if (!s) return text.trim() ? [] : players;
  const onTeam = (t?: Team) => !!t && [t.abbr, t.name, ...t.name.split(" ")].some((x) => plain(x) === s);
  return players.filter((p) => plain(p.name).includes(s) || onTeam(teams[p.teamId]));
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

/** How far a price's win chance can be from every other book's before Compare hides it. */
const FAR_OFF = 0.25;

/**
 * Exchanges post placeholder prices nobody can really bet (ProphetX -9750 where every other book is near +100).
 * True when a price is far from every other book at the same line. Checking each book, not their average, keeps a good
 * price from being hidden by someone else's bad one. With fewer than two others there is no telling which is wrong.
 */
export function isFarOff(b: BookPrice, books: BookPrice[]): boolean {
  if (b.over == null) return false;
  const p = americanToProb(b.over);
  const others = books.filter((x) => x.book !== b.book && x.line === b.line && x.over != null);
  return others.length >= 2 && others.every((x) => Math.abs(americanToProb(x.over!) - p) >= FAR_OFF);
}

/** Each book's quote, without far-off prices. A book posting several lines counts at the main line, else at its line closest to it. */
function quotesByBook(prop: Prop | undefined): Map<string, Quote> {
  const out = new Map<string, Quote>();
  if (!prop) return out;
  const gap = (q: Quote) => Math.abs(q.line - prop.line);
  for (const b of prop.books) {
    if (b.over == null || isFarOff(b, prop.books)) continue;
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
