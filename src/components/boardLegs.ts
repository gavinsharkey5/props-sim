import { atdStake } from "@/lib/atd";
import { capStake } from "@/lib/betLimits";
import { moneyOn, tooThin } from "@/lib/bookPrice";
import type { EvalProp, Side } from "@/lib/evaluate";
import type { MarketDef } from "@/lib/markets";
import { americanToProb, noVig } from "@/lib/odds";
import { placeholderOvers } from "@/lib/placeholder";
import type { Leg, ParlayKind } from "./ParlayBoard";
import { fmtLine } from "./ui";

/** Exchanges don't take parlays. */
export const NO_PARLAY = new Set(["kalshi", "polymarket", "novig", "prophetx"]);
export const PARLAY_PREFS = { atd: "pvParlay", main: "pvMainParlay", ladder: "pvLadParlay" } as const;
/** Where the Parlays legs come from. Plays is now a switch on Main Lines, and there are no NBA touchdowns. */
export const parlayKind = (source: ParlayKind | "plays" | undefined, sport: string): ParlayKind => (!source || source === "plays" || (source === "atd" && sport === "NBA") ? "main" : source);

/** Suggested stake for a built parlay: the ATD table when every leg is an Anytime TD, else a set number of units. Never above your limit at the book. */
export const parlayStake = (atd: boolean, odds: number, ev: number, unit: number, stakeU: number, limits: Parameters<typeof capStake>[1], sport: Parameters<typeof capStake>[2], book: string) =>
  capStake(atd ? atdStake(odds, ev) : Math.round(unit * stakeU * 100) / 100, limits, sport, book).amt;

/** How a leg is named in your parlay: "o49.5 Rec Yds", "Anytime TD". */
export const legLabel = (m: Pick<MarketDef, "key" | "binary" | "label" | "short">, side: Side, line: number) =>
  m.key === "anytime_td" ? "Anytime TD" : m.binary ? `${m.label} ${side === "over" ? "Yes" : "No"}` : `${side === "over" ? "o" : "u"}${fmtLine(line)} ${m.short}`;

export interface AltStep { est?: boolean /* no fair odds: p is what the price implies, and there is no edge */; e: EvalProp; side: Side; line: number; book: string; odds: number; edge: number; p: number; books: number; updated?: string /* when the price was last checked */; money?: number /* dollars available, on prediction markets that say */ }
interface BookRung { book: string; over?: AltStep; under?: AltStep }
export interface LadderRow { line: number; over?: AltStep; under?: AltStep; all: BookRung[] }




/** Every line posted for each player + market at your books, lowest first, with the best over and under. */
export function ladderRows(evals: EvalProp[], myBooks: string[], est = false /* keep prices without fair odds */, real = false /* leave out placeholder overs */, min?: number /* dollars an exchange price needs behind it */): Map<string, LadderRow[]> {
  const fake = new Set<EvalProp["books"][number]>();
  if (real) {
    const quotes = new Map<string, EvalProp["books"]>();
    for (const e of evals) { const pm = `${e.player.id}|${e.market.key}`; quotes.set(pm, [...(quotes.get(pm) ?? []), ...e.books]); }
    for (const q of quotes.values()) for (const b of placeholderOvers(q)) fake.add(b);
  }
  const all = new Map<string, Map<number, LadderRow>>();
  for (const e of evals) {
    const pm = `${e.player.id}|${e.market.key}`;
    const by = all.get(pm) ?? new Map<number, LadderRow>();
    all.set(pm, by);
    for (const b of e.books) {
      if (!myBooks.includes(b.book)) continue;
      const row = by.get(b.line) ?? { line: b.line, all: [] };
      let br = row.all.find((x) => x.book === b.book); // a book can post the same line twice (main + alt feed)
      if (!br) { br = { book: b.book }; row.all.push(br); }
      for (const side of ["over", "under"] as Side[]) {
        const odds = side === "over" ? b.over : b.under;
        const edge = (side === "over" ? b.edgeOver : b.edgeUnder) ?? (est ? 0 : undefined), p = (side === "over" ? b.pOver : b.pUnder) ?? (est && odds != null ? americanToProb(odds) : undefined);
        if (odds == null || edge == null || p == null || tooThin(b, side, min) || (side === "over" && fake.has(b))) continue;
        const money = moneyOn(b, side) ?? undefined;
        if (!br[side] || odds > br[side]!.odds) br[side] = { e, side, line: b.line, book: b.book, odds, edge, p, books: 1, est, updated: b.updated, money };
        const cur = row[side];
        if (!cur) row[side] = { e, side, line: b.line, book: b.book, odds, edge, p, books: 1, est, money };
        else if (odds > cur.odds) Object.assign(cur, { e, book: b.book, odds, edge, p, money });
      }
      by.set(b.line, row);
    }
  }
  const out = new Map<string, LadderRow[]>();
  for (const [k, by] of all) {
    const rows = [...by.values()].sort((a, b) => a.line - b.line);
    for (const r of rows) for (const sd of ["over", "under"] as Side[]) { const c = r[sd]; if (c) c.books = r.all.filter((x) => x[sd]).length; }
    for (const r of rows) r.all.sort((a, b) => (b.over?.odds ?? -1e9) - (a.over?.odds ?? -1e9) || (b.under?.odds ?? -1e9) - (a.under?.odds ?? -1e9));
    out.set(k, rows);
  }
  return out;
}

/** Every posted line, over and under, at every one of your books, as parlay legs. */
export function boardLegs(evals: EvalProp[], ladderMap: Map<string, LadderRow[]>, mainLine: Map<string, number>, myBooks: string[], min?: number): Leg[] {
  const out: Leg[] = [];
  for (const [pm, rows] of ladderMap) {
    for (const row of rows) for (const br of row.all) for (const side of ["over", "under"] as Side[]) {
      const x = br[side];
      if (!x || x.e.market.model.type === "multiDouble") continue;
      const m = x.e.market, atd = m.key === "anytime_td";
      if (atd && (side === "under" || x.e.player.sport === "NBA")) continue;
      const label = legLabel(m, side, row.line);
      const type = atd ? "atd" : m.binary || !x.e.prop.alt || row.line === mainLine.get(pm) ? "main" : "alt"; // a book's own main line counts as main
      out.push({ e: x.e, label, book: br.book, odds: x.odds, p: x.p, edge: x.edge, type, side, line: row.line, isMain: row.line === (mainLine.get(pm) ?? (x.e.prop.alt ? null : x.e.line)) });
    }
  }
  for (const l of unpricedLegs(evals, (b, side) => myBooks.includes(b.book) && !tooThin(b, side, min), mainLine)) out.push(l); // players without a projection
  return out;
}

/** Names the books list in player markets that aren't players. */
const NOT_A_PLAYER = /D\/ST$|^no (touchdown|td|scorer)/i;

/**
 * Lines we have no fair price for (no projection for that player or stat), so the builder can still list every player with odds.
 * The chance to hit comes from the books: the average with the vig taken out where a book posts both sides, else the average of the
 * one-sided prices (a little high, since the vig is still in them).
 */
export function unpricedLegs(evals: EvalProp[], usable: (b: EvalProp["books"][number], side: "over" | "under") => boolean, mainLine: Map<string, number>): Leg[] {
  type Px = { e: EvalProp; b: EvalProp["books"][number] };
  const lines = new Map<string, Px[]>();
  for (const e of evals) {
    if (e.market.model.type === "multiDouble" || NOT_A_PLAYER.test(e.player.name)) continue;
    for (const b of e.books) {
      if (b.pOver != null) continue; // priced: already in the list
      const k = `${e.player.id}|${e.market.key}|${b.line}`;
      const l = lines.get(k);
      if (l) l.push({ e, b }); else lines.set(k, [{ e, b }]);
    }
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);
  const out: Leg[] = [];
  for (const pxs of lines.values()) {
    const fair = avg(pxs.flatMap(({ b }) => (b.over != null && b.under != null ? [noVig(b.over, b.under)[0]] : [])));
    for (const side of ["over", "under"] as const) {
      const p = fair != null ? (side === "over" ? fair : 1 - fair) : avg(pxs.flatMap(({ b }) => (b[side] != null ? [americanToProb(b[side])] : [])));
      if (p == null) continue;
      for (const { e, b } of pxs) {
        const odds = b[side], m = e.market, atd = m.key === "anytime_td";
        if (odds == null || !usable(b, side) || (atd && (side === "under" || e.player.sport === "NBA"))) continue;
        out.push({
          e, book: b.book, odds, p, edge: 0, est: true, side, line: b.line,
          label: atd ? "Anytime TD" : m.binary ? `${m.label} ${side === "over" ? "Yes" : "No"}` : `${side === "over" ? "o" : "u"}${b.line} ${m.short}`,
          isMain: b.line === (mainLine.get(`${e.player.id}|${m.key}`) ?? (e.prop.alt ? null : e.line)),
          type: atd ? "atd" : m.binary || !e.prop.alt || b.line === mainLine.get(`${e.player.id}|${m.key}`) ? "main" : "alt",
        });
      }
    }
  }
  return out;
}
