import { moneyOn, tooThin } from "./bookPrice";
import { groupOf, marketStats } from "./markets";
import type { EvalProp, Side } from "./evaluate";
import { americanToProb } from "./odds";
import type { Sport } from "./types";
import { isUnchecked } from "./verified";

export interface BookPx { book: string; odds: number; edge: number; updated?: string /* when the price was last checked */; money?: number /* dollars available, on prediction markets that say */ }
export interface Play { e: EvalProp; side: Side; line: number; edge: number; p: number; books: BookPx[]; main?: number /* the main line, when this is an alt */; own?: boolean /* a book's own main line, a little off the line most books have (see isOwnLine) */ }

/** How many rungs from the main line an alt line can sit and still be listed on Plays. NBA stops at 2: on past paper bets its 3rd rung lost 28%. */
export const ALT_RUNGS: Record<Sport, number> = { NBA: 2, NFL: 3, CFB: 3 };

/**
 * Which rung an alt line is, counted from the main line in either direction: 1 is the closest. A rung is one stat (main 5.5 rebounds: 6.5, then 7.5),
 * 10 yards for yardage and longest plays, and 25 for passing yards. Fixed steps, not posted lines, because books' own NFL main lines
 * are often a yard or two apart, and a player with few posted lines would jump far from the main line in two or three.
 */
export function rungOf(market: string, line: number, main: number): number {
  const step = market === "pass_yds" || market === "pass_rush_yds" ? 25 : /_(yds|long)$/.test(market) ? 10 : 1;
  return Math.ceil(Math.abs(line - main) / step);
}

/**
 * Is this price a book's own main line, close to the one most books have (DraftKings 20.5 when the rest have 19.5)? Those compete with the
 * main line on edge, so the better number is what shows. Within one rung only: Novig 39.5 when everyone else has 24.5 stays an alt line.
 * A book posting several lines counts at its closest one with enough money to bet, like the dropdown (ProphetX 2.5 with $4 behind it gives way to its 3.5).
 */
export function isOwnLine(e: Pick<EvalProp, "books" | "line"> & { prop?: EvalProp["prop"]; market?: EvalProp["market"] }, b: EvalProp["books"][number], minLiquidity?: number): boolean {
  if (!e.market || e.prop?.alt || e.market.binary || b.altFill || b.line === e.line || rungOf(e.market.key, b.line, e.line) > 1) return false;
  const gap = Math.abs(b.line - e.line);
  return !e.books.some((x) => x.book === b.book && !x.altFill && Math.abs(x.line - e.line) < gap && (["over", "under"] as const).some((s) => x[s] != null && !tooThin(x, s, minLiquidity)));
}

/** The best edge on one side among the books whose own main line is this number, or null. An alt price there is only worth listing when it beats this. */
export function ownEdgeAt(e: EvalProp | undefined, side: Side, line: number, o: { myBooks: string[]; minLiquidity?: number }): number | null {
  const edges = (e?.books ?? []).flatMap((b) => (b.line === line && o.myBooks.includes(b.book) && b[side] != null && !tooThin(b, side, o.minLiquidity) && isOwnLine(e!, b, o.minLiquidity) ? [(side === "over" ? b.edgeOver : b.edgeUnder) ?? -9] : []));
  return edges.length ? Math.max(...edges) : null;
}

/**
 * Every play at or above the edge floor, one per bet a player can make: when a player's markets share a stat
 * (Points vs Pts+Reb+Ast) or a bet group (Rush Yards vs Rush Attempts, Rec Yards vs Receptions, Pass Yards vs
 * Completions) only the highest edge survives; unrelated markets (Points and Steals, Rec Yards and ATD) both stay.
 * Anytime TD "Yes" uses its own floor (`atdFloor`; left out when null). Double/triple-doubles are left out,
 * and so are the other bets never checked against Unabated (see verified.ts) unless `unchecked` is on (Paper Trades keeps logging them).
 * Defense markets (NBA steals, blocks, steals + blocks, turnovers) use `defFloor` when it's given, else the main floor.
 * `keep` drops bets before the best of each group is picked, so the next one that passes takes its place.
 * `maxOdds` drops every longer price. `lineMax` only decides whether a line is listed: one with any price at or under it stays, and shows its best price even when that is longer.
 * `ownLines` lets a book's own nearby main line (see isOwnLine) compete with the main line, and keeps it out of the alt lines. Paper Trades leaves it off, so its results stay comparable.
 * `maxRungs` drops alt lines further than that from the main line (see rungOf), and those with no main line to measure from, before the best line is picked, so a closer one takes its place.
 */
export function collectPlays(
  evals: EvalProp[],
  o: { myBooks: string[]; floor: number; alts: boolean; altsOnly?: boolean; ownLines?: boolean; minOdds?: number | null; maxOdds?: number | null; lineMax?: number | null; maxRungs?: number; atdFloor?: number | null; defFloor?: number; minLiquidity?: number; requireAgree?: boolean; unchecked?: boolean; keep?: (e: EvalProp, side: Side, line: number) => boolean; overStars?: (name: string, id: string) => boolean /* only these players, overs only */ },
): Play[] {
  const byRung = new Map<string, Play>(); // player|market|side|line -> its prices, across every prop carrying that line
  const mainLine = new Map<string, number>(); // player|market -> main line
  const mainProp = new Map<string, EvalProp>();
  for (const e of evals) if (!e.prop.alt) { mainLine.set(`${e.player.id}|${e.market.key}`, e.line); mainProp.set(`${e.player.id}|${e.market.key}`, e); }
  for (const e of evals) {
    const atd = e.market.key === "anytime_td";
    if ((atd && o.atdFloor == null) || e.market.model.type === "multiDouble") continue; // DD/TD not yet verified against Unabated
    if (!o.unchecked && isUnchecked(e)) continue;
    if (o.overStars && !o.overStars(e.player.name, e.player.id)) continue;
    if (!o.alts && !o.altsOnly && e.prop.alt) continue;
    const ml = mainLine.get(`${e.player.id}|${e.market.key}`) ?? (e.prop.alt ? null : e.line);
    for (const side of (atd || o.overStars ? ["over"] : ["over", "under"]) as Side[]) {
      const floor = atd ? o.atdFloor! : groupOf(e.market.key) === "defense" ? o.defFloor ?? o.floor : o.floor;
      const byLine = new Map<number, BookPx[]>();
      let p: Record<number, number> = {};
      for (const b of e.books) {
        if (!o.myBooks.includes(b.book)) continue;
        const isAlt = b.line !== ml;
        const own = !!o.ownLines && isOwnLine(e, b, o.minLiquidity);
        if (o.altsOnly ? !isAlt || own : !o.alts && b.line !== e.line && !own) continue;
        if (o.maxRungs != null && isAlt && (ml == null || rungOf(e.market.key, b.line, ml) > o.maxRungs)) continue;
        if (tooThin(b, side, o.minLiquidity)) continue;
        // projection on the wrong side of the line (yes/no markets have no line to compare)
        if (o.requireAgree && e.projection != null && !e.market.binary && (side === "over" ? e.projection <= b.line : e.projection >= b.line)) continue;
        const odds = side === "over" ? b.over : b.under, edge = side === "over" ? b.edgeOver : b.edgeUnder;
        const pp = side === "over" ? b.pOver : b.pUnder;
        if (odds == null || edge == null || pp == null) continue;
        if (edge < floor) continue;
        if (o.ownLines && o.altsOnly && edge <= (ownEdgeAt(mainProp.get(`${e.player.id}|${e.market.key}`), side, b.line, o) ?? -Infinity)) continue; // the main row already has this number at a better price
        if ((o.minOdds != null && odds < o.minOdds) || (!atd && o.maxOdds != null && odds > o.maxOdds)) continue; // long-shot ATD prices are the point
        byLine.set(b.line, [...(byLine.get(b.line) ?? []), { book: b.book, odds, edge, money: moneyOn(b, side) ?? undefined }]);
        p = { ...p, [b.line]: pp };
      }
      for (const [line, books] of byLine) {
        if (o.keep && !o.keep(e, side, line)) continue;
        const k = `${e.player.id}|${e.market.key}|${side}|${line}`;
        const cur = byRung.get(k);
        const all = [...books, ...(cur?.books ?? [])].sort((a, b) => b.edge - a.edge || b.odds - a.odds)
          .filter((b, i, list) => list.findIndex((x) => x.book === b.book) === i); // a book can post the same line twice (main + alt feed)
        const main = mainLine.get(`${e.player.id}|${e.market.key}`);
        // the play keeps the prop its best price came from
        const own = cur && cur.edge >= all[0].edge ? cur : { e, side, line, edge: all[0].edge, p: p[line], main: main != null && main !== line ? main : undefined, own: !!o.ownLines && !o.altsOnly && !o.alts && line !== e.line ? true : undefined };
        byRung.set(k, { ...own, books: all });
      }
    }
  }
  const best = new Map<string, Play>(); // player|market|side -> best line
  for (const pl of byRung.values()) {
    if (o.lineMax != null && pl.e.market.key !== "anytime_td" && !pl.books.some((b) => b.odds <= o.lineMax!)) continue;
    const k = `${pl.e.player.id}|${pl.e.market.key}|${pl.side}`;
    const cur = best.get(k);
    if (!cur || pl.edge > cur.edge) best.set(k, pl);
  }
  // one play per overlapping group, highest edge wins
  const byPlayer = new Map<string, Play[]>();
  for (const pl of best.values()) byPlayer.set(pl.e.player.id, [...(byPlayer.get(pl.e.player.id) ?? []), pl]);
  const out: Play[] = [];
  for (const list of byPlayer.values()) {
    list.sort((a, b) => b.edge - a.edge);
    const kept: Play[] = [];
    for (const pl of list) {
      const st = betStats(pl.e);
      if (kept.some((k) => k.e.market.key === pl.e.market.key || betStats(k.e).some((s) => st.includes(s)))) continue;
      kept.push(pl);
    }
    out.push(...kept);
  }
  return out.sort((a, b) => b.edge - a.edge);
}

/**
 * Prices for a market's main-line row, best edge first: the main line, plus any book's own line close to it (see isOwnLine), the same ones Plays
 * uses. Without edges only the main line counts, since odds at different numbers can't be compared. A book posting a line farther off
 * (Novig 39.5 when everyone else has 24.5) is an alt line, not a better main line. Only when none of your books has the main line
 * are the other lines returned, so the row still shows a price.
 */
export function mainPrices(e: Parameters<typeof isOwnLine>[0], side: Side, o: { myBooks: string[]; minLiquidity: number }) {
  const all = e.books.flatMap((b) => {
    const odds = side === "over" ? b.over : b.under;
    if (odds == null || !o.myBooks.includes(b.book) || tooThin(b, side, o.minLiquidity)) return [];
    return [{ book: b.book, line: b.line, own: isOwnLine(e, b, o.minLiquidity), odds, money: moneyOn(b, side) ?? undefined, edge: (side === "over" ? b.edgeOver : b.edgeUnder) ?? null, p: (side === "over" ? b.pOver : b.pUnder) ?? null }];
  });
  const main = all.filter((b) => b.line === e.line || (b.own && b.edge != null));
  return (main.length ? main : all).sort((a, b) => (b.edge ?? -9) - (a.edge ?? -9) || b.odds - a.odds);
}

/**
 * Which side of a market NFL Player Cards and TD Allocation list, or null to leave it off. "No Anytime TD" is never listed: a market that leans No
 * shows Yes when Yes clears its own minimum edge at your books (the No price can carry the bigger edge), and nothing otherwise.
 */
export function cardSide(e: Pick<EvalProp, "books" | "line" | "side" | "market">, o: { myBooks: string[]; minLiquidity: number; atdFloor: number; inRange?: (odds: number) => boolean }): Side | null {
  if (e.market.key !== "anytime_td" || e.side === "over") return e.side;
  const yes = mainPrices(e, "over", o).filter((b) => b.line === e.line && (!o.inRange || o.inRange(b.odds)))[0];
  return yes?.edge != null && yes.edge >= o.atdFloor ? "over" : null;
}

/** How far an alt price's win chance can be from the other books' middle price before the dropdown drops it. */
const FAR_FILL = 0.1;

/**
 * Is this filled-in alt price far from the other books at the main line, on either side? Other filled-in prices count too, so one odd
 * main price can't make several normal ones look far. Also true when there is nothing to compare it with.
 */
function farFill(e: Pick<EvalProp, "books" | "line">, b: EvalProp["books"][number]): boolean {
  let compared = false;
  for (const s of ["over", "under"] as const) {
    const odds = b[s];
    const others = e.books.flatMap((x) => (x !== b && x.line === e.line && x[s] != null ? [americanToProb(x[s])] : [])).sort((x, y) => x - y);
    if (odds == null || !others.length) continue;
    compared = true;
    const n = others.length, mid = (others[(n - 1) >> 1] + others[n >> 1]) / 2;
    if (Math.abs(americanToProb(odds) - mid) >= FAR_FILL) return true;
  }
  return !compared;
}

export interface BookLine { book: string; line: number; over: number | null; under: number | null; edge: number | null; p: number | null; updated?: string; overMoney?: number; underMoney?: number }

/**
 * Each of your books' own main line for a market, for the dropdown on Plays and Player Cards. `e` is the main prop; `edge` and `p` are
 * for `side` at that book's own line. A book posting several lines counts at the one closest to the main line. An alt price filled in at the
 * main line is used only when the book has no main line of its own and the price is near the other books (see farFill), so BetMGM -325
 * when everyone else is near -110 stays out. A row priced from one of those shows a book the list doesn't have.
 * Books on the main line or close to it (see isOwnLine) come first, best edge first, so the row's own price leads; books farther off follow, nearest first.
 * `thin` also lists prices with very little money behind them, after the others in their group.
 */
export function bookLines(e: Parameters<typeof isOwnLine>[0], side: Side, o: { myBooks: string[]; minLiquidity: number; thin?: boolean }): BookLine[] {
  const gap = (l: { line: number }) => Math.abs(l.line - e.line);
  const by = new Map<string, BookLine>();
  const far = (l: BookLine) => (l.line === e.line || (l.edge != null && e.market && rungOf(e.market.key, l.line, e.line) <= 1) ? 0 : gap(l));
  // real main lines first, so a filled-in alt price never replaces one
  for (const b of [...e.books.filter((x) => !x.altFill), ...e.books.filter((x) => x.altFill)]) {
    // a side without enough money behind it shows no price, unless asked for
    const over = !o.thin && tooThin(b, "over", o.minLiquidity) ? null : b.over, under = !o.thin && tooThin(b, "under", o.minLiquidity) ? null : b.under;
    if ((b.altFill && (by.has(b.book) || farFill(e, b))) || (over == null && under == null) || !o.myBooks.includes(b.book)) continue;
    const cur = by.get(b.book);
    if (cur && gap(cur) <= gap(b)) continue;
    by.set(b.book, { book: b.book, line: b.line, over, under, updated: b.updated, overMoney: moneyOn(b, "over") ?? undefined, underMoney: moneyOn(b, "under") ?? undefined, edge: (side === "over" ? (over != null ? b.edgeOver : null) : under != null ? b.edgeUnder : null) ?? null, p: (side === "over" ? b.pOver : b.pUnder) ?? null });
  }
  const thin = (l: BookLine) => Number(tooThin(l, side, o.minLiquidity));
  return [...by.values()].sort((a, b) => far(a) - far(b) || thin(a) - thin(b) || (b.edge ?? -9) - (a.edge ?? -9) || gap(a) - gap(b) || (b[side] ?? -1e9) - (a[side] ?? -1e9));
}

export interface Rung { line: number; p: number; prices: (BookPx & { e: EvalProp })[] /* best price first */ }

/**
 * The ladder behind an alt line row: every line posted for one player, market and side, with each of your books' prices. It runs from the
 * main line toward longer odds (up for overs, down for unders), starting sooner when the row's own line is on the short side.
 * `evals` is every prop for that player and market, main and alt. Each price keeps the prop it came from, so it can be picked.
 * `thin` also lists prices with very little money behind them, after the others, so one never stands as a line's best price over a real one.
 */
export function ladderRungs(evals: EvalProp[], side: Side, line: number, o: { myBooks: string[]; minLiquidity: number; thin?: boolean }): Rung[] {
  const thin = (x: BookPx) => tooThin({ liquidity: x.money }, side, o.minLiquidity);
  const order = (a: BookPx, b: BookPx) => Number(thin(a)) - Number(thin(b)) || b.odds - a.odds;
  const dir = side === "over" ? 1 : -1;
  const main = evals.find((e) => !e.prop.alt)?.line ?? line;
  const from = Math.min(main * dir, line * dir);
  const by = new Map<number, Rung>();
  for (const e of evals) for (const b of e.books) {
    if (b.line * dir < from || !o.myBooks.includes(b.book) || (!o.thin && tooThin(b, side, o.minLiquidity))) continue;
    const odds = b[side], edge = side === "over" ? b.edgeOver : b.edgeUnder, p = side === "over" ? b.pOver : b.pUnder;
    if (odds == null || edge == null || p == null) continue;
    const money = moneyOn(b, side) ?? undefined;
    const r = by.get(b.line) ?? { line: b.line, p, prices: [] };
    by.set(b.line, r);
    const cur = r.prices.findIndex((x) => x.book === b.book); // a book can post the same line twice (main + alt feed)
    const px = { book: b.book, odds, edge, updated: b.updated, money, e };
    if (cur < 0) r.prices.push(px);
    else if (order(px, r.prices[cur]) < 0) r.prices[cur] = px;
  }
  const out = [...by.values()].sort((a, b) => (a.line - b.line) * dir);
  for (const r of out) r.prices.sort(order);
  return out;
}

/**
 * Keep one bet per player per overlapping group (Rush Yards vs Rush Attempts, Points vs PRA, ...), the highest edge.
 * Works on any list of rows that carry the prop and its edge; the order of the list is kept.
 */
export function oneBetPerGroup<T extends { e: EvalProp; edge: number | null }>(rows: T[]): T[] {
  const kept = new Map<string, T[]>();
  for (const r of [...rows].sort((a, b) => (b.edge ?? 0) - (a.edge ?? 0))) {
    const mine = kept.get(r.e.player.id) ?? [];
    const st = betStats(r.e);
    if (mine.some((k) => k.e.market.key === r.e.market.key || betStats(k.e).some((s) => st.includes(s)))) continue;
    kept.set(r.e.player.id, [...mine, r]);
  }
  const keep = new Set([...kept.values()].flat());
  return rows.filter((r) => keep.has(r));
}

/** NFL/CFB bet groups: volume and yardage on the same touches are one bet. ATD stands alone. */
export const SAME_BET: Record<string, string> = { rush_att: "rush_yds", rec: "rec_yds", pass_cmp: "pass_yds" };
export const betStats = (e: EvalProp) => marketStats(e.market).map((s) => SAME_BET[s] ?? s);
