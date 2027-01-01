import { moneyOn } from "./bookPrice";
import { MARKET_BY_KEY, type MarketDef } from "./markets";
import { makeDist } from "./dist";
import { americanToProb, noVig } from "./odds";
import { posGroup } from "./positions";
import { BOOKS, type BookPrice, type Player, type Prop, type Team } from "./types";

/** Only players of the same type can be compared, so both sides have the same markets. Receivers and tight ends share a type. */
export type CompareType = "QB" | "RB" | "REC";
export const COMPARE_TYPE_LABEL: Record<CompareType, string> = { QB: "QBs", RB: "RBs", REC: "WRs and TEs" };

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

export interface Quote { line: number; over: number | null; under?: number; money?: number /* dollars available at the over price */ }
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

/** How far a price's win chance can be from every other book's before Compare (and Ladders) hides it. */
export const FAR_OFF = 0.25;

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
  const gap = (q: { line: number }) => Math.abs(q.line - prop.line);
  for (const b of prop.books) {
    if (b.over == null || isFarOff(b, prop.books)) continue;
    const cur = out.get(b.book);
    if (!cur || gap(b) < gap(cur)) out.set(b.book, { line: b.line, over: b.over, under: b.under ?? undefined, money: moneyOn(b, "over") ?? undefined });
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
  return compareMarkets(main, COMPARE_MARKETS[type], aId, bId);
}

function compareMarkets(main: Map<string, Prop>, keys: string[], aId: string | undefined, bId: string | undefined): CompareMarket[] {
  return keys.map((key) => {
    const pa = main.get(`${aId}:${key}`), pb = main.get(`${bId}:${key}`);
    const qa = quotesByBook(pa), qb = quotesByBook(pb);
    const atMain = (p: Prop | undefined, q: Map<string, Quote>, book: string) => !!p && q.get(book)?.line === p.line;
    // price both players at the same book when one has both, so a tie on the line isn't decided by which book was used
    const shared = BOOK_ORDER.find((k) => atMain(pa, qa, k) && atMain(pb, qb, k));
    const headline = (p: Prop | undefined, q: Map<string, Quote>): Quote | null => {
      if (!p) return null;
      const book = shared ?? BOOK_ORDER.find((k) => atMain(p, q, k));
      return book ? q.get(book)! : { line: p.line, over: null };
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

// ---------- Fantasy mode: full or half PPR points from the books' lines ----------

/** Who can be compared on fantasy points: QBs with QBs, and any RB, WR or TE with any other. */
export type FantasyType = "QB" | "FLEX";
export const FANTASY_TYPE_LABEL: Record<FantasyType, string> = { QB: "QBs", FLEX: "RBs, WRs and TEs" };

export function fantasyType(p: Player | undefined): FantasyType | null {
  const t = compareType(p);
  return t && (t === "QB" ? "QB" : "FLEX");
}

/** Full PPR gives a point per catch, half PPR half a point. Everything else scores the same. */
export type Scoring = "full" | "half";
export const SCORING_LABEL: Record<Scoring, string> = { full: "Full PPR", half: "Half PPR" };

/** Full PPR points for one of each stat. */
const PPR: Record<string, number> = { pass_yds: 0.04, pass_td: 4, pass_int: -2, rush_yds: 0.1, rec: 1, rec_yds: 0.1, anytime_td: 6 };
const worth = (market: string, scoring: Scoring) => PPR[market] * (market === "rec" && scoring === "half" ? 0.5 : 1);
const FANTASY_MARKETS: Record<FantasyType, string[]> = {
  QB: ["pass_yds", "pass_td", "pass_int", "rush_yds", "anytime_td"],
  FLEX: ["rush_yds", "rec", "rec_yds", "anytime_td"],
};
/** Without one of these a total is missing too much to compare. Any other missing line counts as 0. */
const FANTASY_NEEDS: Record<CompareType, string[]> = {
  QB: ["pass_yds", "pass_td"],
  RB: ["rush_yds", "anytime_td"],
  REC: ["rec", "rec_yds", "anytime_td"],
};
/** Counts, where the line alone is too coarse (nearly every QB is 1.5 TDs, and a catch is up to a full point), so the price sets the average. */
const FROM_PRICE = new Set(["rec", "pass_td", "pass_int", "anytime_td"]);

/** The average whose chance of going over the line matches the price, with the book's cut removed when it posts both sides. */
function averageFromPrice(q: Quote): number {
  const p = q.under == null ? americanToProb(q.over!) : noVig(q.over!, q.under)[0];
  let lo = 0, hi = 25;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const { cdf } = makeDist("poisson", mid);
    const over = 1 - cdf(q.line), under = cdf(Math.ceil(q.line) - 1); // landing on a whole-number line refunds the bet
    if (over / (over + under) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Fantasy points a market is worth: the line itself for yards; for catches, touchdowns and interceptions, the average the price points to. */
export function fantasyPoints(market: string, q: Quote | null, scoring: Scoring = "full"): number | null {
  if (!q) return null;
  const each = worth(market, scoring);
  if (!FROM_PRICE.has(market)) return q.line * each;
  if (q.over != null) return averageFromPrice(q) * each;
  return market === "anytime_td" ? null : q.line * each; // a yes/no market says nothing without a price
}

export interface FantasyTotal { points: number; missing: string[] } // missing: labels of lines the total can't do without
export interface FantasyMarket extends CompareMarket { points: { a: number | null; b: number | null } }
export interface FantasyCompare { a: FantasyTotal | null; b: FantasyTotal | null; higher: Higher; rows: FantasyMarket[] }

export function compareFantasy(main: Map<string, Prop>, a: Player | undefined, b: Player | undefined, scoring: Scoring = "full"): FantasyCompare {
  const type = fantasyType(a ?? b);
  if (!type) return { a: null, b: null, higher: null, rows: [] };
  const rows = compareMarkets(main, FANTASY_MARKETS[type], a?.id, b?.id)
    .map((r): FantasyMarket => {
      const points = { a: fantasyPoints(r.market.key, r.a, scoring), b: fantasyPoints(r.market.key, r.b, scoring) };
      return { ...r, points, higher: morePoints(points.a, points.b), books: PPR[r.market.key] < 0 ? r.books.map((x) => ({ ...x, higher: flip(x.higher) })) : r.books };
    })
    .filter((r) => r.a || r.b)
    // interceptions only take points away, so a QB without that line would look better for it
    .filter((r) => r.market.key !== "pass_int" || ((!a || r.a) && (!b || r.b)));
  const total = (p: Player | undefined, side: "a" | "b"): FantasyTotal | null => p ? {
    points: rows.reduce((n, r) => n + (r.points[side] ?? 0), 0),
    missing: FANTASY_NEEDS[compareType(p)!].filter((k) => rows.find((r) => r.market.key === k)?.points[side] == null).map((k) => MARKET_BY_KEY[k].label),
  } : null;
  const ta = total(a, "a"), tb = total(b, "b");
  const fair = ta && tb && !ta.missing.length && !tb.missing.length;
  return { a: ta, b: tb, higher: fair ? morePoints(ta.points, tb.points) : null, rows };
}

/** Compared as shown, to so many decimals, so equal numbers never have a winner. */
function more(a: number | null, b: number | null, decimals: number): Higher {
  if (a == null || b == null) return null;
  const gap = Number(a.toFixed(decimals)) - Number(b.toFixed(decimals));
  return gap > 0 ? "a" : gap < 0 ? "b" : null;
}
const morePoints = (a: number | null, b: number | null) => more(a, b, 1);

const flip = (h: Higher): Higher => (h === "a" ? "b" : h === "b" ? "a" : null);

/** The same players, most fantasy points first. Anyone missing a line the total needs goes last. */
export function byFantasyPoints(players: Player[], main: Map<string, Prop>, scoring: Scoring = "full"): Player[] {
  const totals = new Map(players.map((p) => [p.id, compareFantasy(main, p, undefined, scoring).a!]));
  const short = (p: Player) => (totals.get(p.id)!.missing.length ? 1 : 0);
  return [...players].sort((x, y) => short(x) - short(y) || totals.get(y.id)!.points - totals.get(x.id)!.points);
}

// ---------- Groups: two or more players on a side ----------

/** The most players one side can hold. */
export const MAX_SIDE = 5;

export interface GroupLine { id: string; q: Quote | null; points: number | null }
/** One side of a market. `total`: the lines added up, touchdowns expected, or fantasy points. Null when nobody has a line. */
export interface GroupSide { lines: GroupLine[]; total: number | null; partial: boolean }
export interface GroupMarket { market: MarketDef; a: GroupSide; b: GroupSide; higher: Higher }
export interface GroupCompare { rows: GroupMarket[]; higher: Higher; totals: { a: FantasyTotal; b: FantasyTotal } | null /* fantasy only */ }

/** Both sides of the address as players: nobody twice, and only the first player's type. `left` counts the ones of another type. */
export function readSides(a: string | null, b: string | null, pool: Player[], typeOf: (p: Player | undefined) => string | null): { a: Player[]; b: Player[]; left: number } {
  const byId = new Map(pool.map((p) => [p.id, p])), used = new Set<string>();
  let type: string | null = null, left = 0;
  const read = (ids: string | null) => (ids?.split(",") ?? []).flatMap((id) => {
    const p = byId.get(id);
    if (!p || used.has(id)) return [];
    used.add(id);
    type ??= typeOf(p);
    if (typeOf(p) !== type) { left++; return []; }
    return [p];
  }).slice(0, MAX_SIDE);
  const first = read(a);
  return { a: first, b: read(b), left };
}

/** Each side added up, market by market. Nobody wins while the sides are uneven or a line is missing. Pass `scoring` for fantasy points. */
export function compareGroups(main: Map<string, Prop>, a: Player[], b: Player[], scoring?: Scoring): GroupCompare {
  const all = [...a, ...b], even = a.length === b.length;
  const keys = scoring ? FANTASY_MARKETS[fantasyType(all[0])!] : COMPARE_MARKETS[compareType(all[0])!];
  const quotes = new Map(all.map((p) => [p.id, new Map(compareMarkets(main, keys, p.id, undefined).map((r) => [r.market.key, r.a]))]));
  const quote = (p: Player, key: string) => quotes.get(p.id)!.get(key) ?? null;
  const needs = (p: Player, key: string) => !scoring || FANTASY_NEEDS[compareType(p)!].includes(key);
  const shown = keys.filter((k) => !scoring || (all.some((p) => quote(p, k)) && (k !== "pass_int" || all.every((p) => quote(p, k))))); // see compareFantasy
  const rows = shown.map((key): GroupMarket => {
    const market = MARKET_BY_KEY[key];
    const side = (players: Player[]): GroupSide => {
      const lines = players.map((p) => { const q = quote(p, key); return { id: p.id, q, points: scoring ? fantasyPoints(key, q, scoring) : null }; });
      const values = lines.map((l) => (scoring ? l.points : !l.q ? null : !market.binary ? l.q.line : l.q.over == null ? null : averageFromPrice(l.q))); // yes/no odds can't be added, so touchdowns use the average
      const has = values.filter((v) => v != null);
      return { lines, total: has.length ? has.reduce((n, v) => n + v, 0) : null, partial: values.some((v, i) => v == null && needs(players[i], key)) };
    };
    const x = side(a), y = side(b);
    return { market, a: x, b: y, higher: even && !x.partial && !y.partial ? more(x.total, y.total, scoring ? 1 : 2) : null };
  });
  if (!scoring) return { rows, higher: null, totals: null };
  const total = (players: Player[], side: "a" | "b"): FantasyTotal => ({
    points: rows.reduce((n, r) => n + (r[side].total ?? 0), 0),
    missing: players.flatMap((p) => FANTASY_NEEDS[compareType(p)!].filter((k) => fantasyPoints(k, quote(p, k), scoring) == null).map((k) => `${p.name} ${MARKET_BY_KEY[k].label}`)),
  });
  const totals = { a: total(a, "a"), b: total(b, "b") };
  return { rows, totals, higher: even && !totals.a.missing.length && !totals.b.missing.length ? more(totals.a.points, totals.b.points, 1) : null };
}
