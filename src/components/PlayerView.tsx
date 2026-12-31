"use client";
import { moneyOn, tooThin } from "@/lib/bookPrice";
import { useCallback, useMemo, useState } from "react";
import { useApp } from "@/store/app";
import { americanToProb, formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import { groupOf } from "@/lib/markets";
import { BetLink, PickButton, PlacedToggle, placedKey, toPick, usePlaced } from "./edges/common";
import ParlayBoard, { atdLegs, mainLegs, parlayKind, unpricedLegs, type Leg, type ParlayKind } from "./ParlayBoard";
import { NO_BET, passesBet } from "@/lib/betFilters";
import { cardSide, collectPlays, ladderRungs, mainPrices } from "@/lib/plays";
import { hasStarList, isStar } from "@/lib/stars";
import type { EvalProp, Side } from "@/lib/evaluate";
import { capStake } from "@/lib/betLimits";
import { ATD_EDGE_BANDS, ATD_TABLE, atdCell, atdStake, isAtdYes } from "@/lib/atd";
import { nflSimulatorHref } from "@/lib/nflSim/link";
import { simulatorHref } from "@/lib/nbaSim/link";
import AtdStakeTable, { AtdViewSwitch } from "./AtdStakeTable";
import { BookBadge, Liquidity, TeamMark, cx, fmtLine } from "./ui";
import DataStatus from "./DataStatus";
import GameStrip from "./GameStrip";
import { isLadderRung, recentHit } from "@/lib/recent";
import { placeholderOvers } from "@/lib/placeholder";
import { useProjections } from "@/lib/useProjections";
import LoadProjections, { UploadHint } from "./LoadProjections";
import { FiltersButton, MaxTag, PlayerPhoto, money } from "./plays/common";
import InjuryTag from "./InjuryTag";
import Ladders from "./Ladders";
import PlayerCards, { type CardsChrome } from "./PlayerCards";
import { SortTh, oddsKey, sortControl, sortRows, type SortState } from "./sortable";
import { SportTitleLogo } from "./shell/nav";

export interface MarketRow {
  e: EvalProp;
  over: boolean;
  lean: string;
  edge: number | null;
  fair: number | null;
  best?: { book: string; odds: number; line: number; money?: number /* dollars available */ };
  bookCount: number;
  offLine: boolean; // no book you use has the main line, so this price is at another line (never counted as a main-line play)
  alts: AltStep[]; // alt lines (both sides) clearing the alt floor
}

export interface AltStep { est?: boolean /* no fair odds: p is what the price implies, and there is no edge */; e: EvalProp; side: Side; line: number; book: string; odds: number; edge: number; p: number; books: number; updated?: string /* when the price was last checked */; money?: number /* dollars available, on prediction markets that say */ }
const NO_STARS: string[] = [];
/** "[logo] vs [logo]" */
function Matchup({ e, size = 14 }: { e: EvalProp; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <TeamMark team={e.team} size={size} />
      <span className="text-dim">{e.game.homeId === e.team.id ? "vs" : "@"}</span>
      <TeamMark team={e.opp} size={size} />
    </span>
  );
}
interface BookRung { book: string; over?: AltStep; under?: AltStep }
export interface LadderRow { line: number; over?: AltStep; under?: AltStep; all: BookRung[] }



/** Every line posted for each player + market at your books, lowest first, with the best over and under. */
function ladderRows(evals: EvalProp[], myBooks: string[], est = false /* keep prices without fair odds */, real = false /* leave out placeholder overs */): Map<string, LadderRow[]> {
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
        if (odds == null || edge == null || p == null || tooThin(b, side) || (side === "over" && fake.has(b))) continue;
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
function boardLegs(evals: EvalProp[], ladderMap: Map<string, LadderRow[]>, mainLine: Map<string, number>, myBooks: string[]): Leg[] {
  const out: Leg[] = [];
  for (const [pm, rows] of ladderMap) {
    for (const row of rows) for (const br of row.all) for (const side of ["over", "under"] as Side[]) {
      const x = br[side];
      if (!x || x.e.market.model.type === "multiDouble") continue;
      const m = x.e.market, atd = m.key === "anytime_td";
      if (atd && (side === "under" || x.e.player.sport === "NBA")) continue;
      const label = atd ? "Anytime TD" : m.binary ? `${m.label} ${side === "over" ? "Yes" : "No"}` : `${side === "over" ? "o" : "u"}${fmtLine(row.line)} ${m.short}`;
      const type = atd ? "atd" : m.binary || !x.e.prop.alt || row.line === mainLine.get(pm) ? "main" : "alt"; // a book's own main line counts as main
      out.push({ e: x.e, label, book: br.book, odds: x.odds, p: x.p, edge: x.edge, type, side, line: row.line, isMain: row.line === (mainLine.get(pm) ?? (x.e.prop.alt ? null : x.e.line)) });
    }
  }
  for (const l of unpricedLegs(evals, (b, side) => myBooks.includes(b.book) && !tooThin(b, side), mainLine)) out.push(l); // players without a projection
  return out;
}

const NO_EVALS: EvalProp[] = [];

export default function PlayerView({ evals, fmt, mode = "player", chrome, boardEvals = evals, searchEvals = NO_EVALS }: { evals: EvalProp[]; boardEvals?: EvalProp[] /* every game and market, whatever the filters: keeps your picked legs priced */; searchEvals?: EvalProp[] /* every game, in the markets shown: who a name search in the parlay builder can find */; fmt: OddsFormat; mode?: "player" | "ladders" | "td" | "parlays"; chrome: CardsChrome }) {
  const floor = useApp((st) => st.edgePrefs.threshold) / 100; // edge floor, e.g. 25%
  const atdFloor = useApp((st) => st.edgePrefs.atdThreshold ?? 0.5) / 100; // Anytime TD "Yes" has its own floor
  const defFloor = useApp((st) => st.edgePrefs.defThreshold ?? 20) / 100; // and so do NBA defense markets
  const floorOf = (r: { e: EvalProp; over: boolean }) => (isAtdYes(r.e.market.key, r.over ? "over" : "under") ? atdFloor : groupOf(r.e.market.key) === "defense" ? defFloor : floor);
  const sport = useApp((st) => st.sport);
  const { projections, rankBy } = useProjections(sport);
  const minLiquidity = useApp((st) => st.edgePrefs.minLiquidity ?? 10);
  const inEdge = (r: MarketRow) => !r.offLine && (r.edge ?? 0) >= floorOf(r);
  const minOdds = useApp((st) => st.grid.pvMinOdds ?? null);
  const maxOdds = useApp((st) => st.grid.pvMaxOdds ?? null);
  const setEdgePrefs = useApp((st) => st.setEdgePrefs);
  const inRange = (o: number) => (minOdds == null || o >= minOdds) && (maxOdds == null || o <= maxOdds);
  const ap = useApp((st) => st.altPrefs);
  const allMyBooks = useApp((st) => st.settings.myBooks);
  const hiddenBooks = useApp((st) => st.grid.pvHiddenBooksBy?.[st.sport] ?? st.grid.pvHiddenBooks) ?? NO_STARS; // per sport
  const myBooks = useMemo(() => allMyBooks.filter((b) => !hiddenBooks.includes(b)), [allMyBooks, hiddenBooks]); // books shown on this page

  // alt lines per player|market: every line other than the main one, at the user's books, clearing the alt filters
  const altsBy = useMemo(() => {
    const mainLine = new Map<string, number>();
    for (const e of evals) if (!e.prop.alt) mainLine.set(`${e.player.id}|${e.market.key}`, e.line);
    const best = new Map<string, AltStep>();
    const altMin = minOdds ?? ap.minOdds, altMax = maxOdds ?? ap.maxOdds;
    for (const e of evals) {
      const pm = `${e.player.id}|${e.market.key}`;
      for (const side of ["over", "under"] as Side[]) {
        for (const b of e.books) {
          const ml = mainLine.get(pm);
          if (b.line === ml || (ml != null && b.line < ml && e.prop.alt) || !myBooks.includes(b.book)) continue; // rungs above the main line, plus any book whose own main line is lower
          if (tooThin(b, side, minLiquidity)) continue;
          const odds = side === "over" ? b.over : b.under, edge = side === "over" ? b.edgeOver : b.edgeUnder, p = side === "over" ? b.pOver : b.pUnder;
          if (odds == null || edge == null || p == null) continue;
          if (edge * 100 < ap.threshold || p * 100 < ap.minProb || odds < altMin || odds > altMax) continue;
          if (ap.requireAgree && e.projection != null && (side === "over" ? e.projection <= b.line : e.projection >= b.line)) continue;
          const k = `${pm}|${side}|${b.line}`;
          const cur = best.get(k);
          if (!cur) best.set(k, { e, side, line: b.line, book: b.book, odds, edge, p, books: 1 });
          else { cur.books++; if (odds > cur.odds) Object.assign(cur, { book: b.book, odds, edge, p }); }
        }
      }
    }
    const out = new Map<string, AltStep[]>();
    for (const st of best.values()) {
      const k = `${st.e.player.id}|${st.e.market.key}`;
      out.set(k, [...(out.get(k) ?? []), st]);
    }
    for (const arr of out.values()) arr.sort((a, b) => (a.side === b.side ? (a.side === "over" ? a.line - b.line : b.line - a.line) : a.side === "over" ? -1 : 1));
    return out;
  }, [evals, myBooks, ap, minOdds, maxOdds, minLiquidity]);

  const players = useMemo(() => {
    const by = new Map<string, MarketRow[]>();
    for (const e of evals) {
      if (e.prop.alt) continue;
      const side = mode === "td" || (mode === "player" && sport === "NFL") ? cardSide(e, { myBooks, minLiquidity, atdFloor, inRange }) : e.side;
      if (!side) continue;
      const over = side === "over";
      const bks = mainPrices(e, side, { myBooks, minLiquidity }).filter((b) => inRange(b.odds));
      if (!bks.length && (minOdds != null || maxOdds != null) && !altsBy.get(`${e.player.id}|${e.market.key}`)?.length) continue; // nothing inside the odds range
      const row: MarketRow = {
        e, over,
        lean: e.market.binary ? (over ? "Yes" : "No") : `${over ? "o" : "u"}${fmtLine(bks[0]?.line ?? e.line)}`,
        edge: bks[0]?.edge ?? null,
        fair: bks[0] && bks[0].line !== e.line && bks[0].p != null ? probToAmerican(bks[0].p) : e.fair ? (over ? e.fair.over : e.fair.under) : null,
        best: bks[0] ? { book: bks[0].book, odds: bks[0].odds, line: bks[0].line, money: bks[0].money } : undefined,
        bookCount: bks.length,
        offLine: !!bks[0] && bks[0].line !== e.line,
        alts: altsBy.get(`${e.player.id}|${e.market.key}`) ?? [],
      };
      const list = by.get(e.player.id) ?? [];
      list.push(row);
      by.set(e.player.id, list);
    }
    return [...by.values()]
      .map((rows) => rows.sort((a, b) => (b.edge ?? -9) - (a.edge ?? -9)))
      .sort((a, b) => (b[0].edge ?? -9) - (a[0].edge ?? -9));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evals, minOdds, maxOdds, altsBy, myBooks, minLiquidity, mode, sport, atdFloor]);

  const kellyMult = useApp((st) => st.settings.kellyFraction);
  const toOpp = (r: MarketRow): EdgeOpp | null => {
    if (!r.best) return null;
    const side = r.over ? "over" : "under";
    const line = r.best.line;
    // no projections at all: the bet can still be opened and picked, with no edge
    if (!chrome.priced) return { key: `${r.e.prop.id}|${side}`, e: r.e, side, line, book: r.best.book, odds: r.best.odds, edge: 0, p: americanToProb(r.best.odds), est: true, kelly: 0, altCount: 0, label: oppLabel(r.e, side, line), bookCount: r.bookCount };
    if (r.edge == null || !r.e.fair) return null;
    const bp = line === r.e.line ? null : r.e.books.find((b) => b.book === r.best!.book && b.line === line);
    const p = (bp ? (r.over ? bp.pOver : bp.pUnder) : null) ?? (r.over ? r.e.fair.pOver : r.e.fair.pUnder);
    return {
      key: `${r.e.prop.id}|${side}`, e: r.e, side, line, book: r.best.book, odds: r.best.odds, edge: r.edge, p,
      kelly: kellyFraction(r.best.odds, p) * kellyMult, altCount: 0, label: oppLabel(r.e, side, line), bookCount: r.bookCount,
    };
  };
  const altOpp = (a: AltStep): EdgeOpp => ({
    key: `${a.e.prop.id}|${a.side}|${a.line}`, e: a.e, side: a.side, line: a.line, book: a.book, odds: a.odds, edge: a.edge, p: a.p, ...(a.est ? { est: true } : {}),
    kelly: kellyFraction(a.odds, a.p) * kellyMult, altCount: 0, label: oppLabel(a.e, a.side, a.line), bookCount: a.books,
  });
  const evalsByMarket = useMemo(() => {
    const m = new Map<string, EvalProp[]>();
    for (const e of evals) { const k = `${e.player.id}|${e.market.key}`; const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); }
    return m;
  }, [evals]);
  /** The ladder under a Player Cards row, the same one Plays shows under an alt line. */
  const rungsFor = (e: EvalProp, side: Side, line: number) => ladderRungs(evalsByMarket.get(`${e.player.id}|${e.market.key}`) ?? [], side, line, { myBooks, minLiquidity });
  const atdRows = useMemo(
    () => players.flatMap((rows) => rows.filter((r) => r.e.market.key === "anytime_td" && r.over && r.best && r.edge != null && inEdge(r)))
      .sort((a, b) => atdStake(b.best!.odds, b.edge!) - atdStake(a.best!.odds, a.edge!) || b.edge! - a.edge!),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [players, atdFloor],
  );
  const settings = useApp((st) => st.settings);
  const edgeCls = (x: number | null) => (x == null ? "text-dim" : x >= 0.2 ? "text-up" : x > 0 ? "text-fg" : "text-down");


  const Price = ({ odds, book, big, center, iconOnly }: { odds: number; book: string; big?: boolean; center?: boolean; iconOnly?: boolean }) => (
    <span className={cx("flex items-center gap-2 whitespace-nowrap", center && "justify-center")}>
      <span className={cx(center ? "" : "w-12 text-right", " font-bold tabular-nums text-strong", big ? "text-[15px]" : "text-[13px]")}>{formatOdds(odds, fmt)}</span>
      <BookBadge book={book} size="sm" iconOnly={iconOnly} className={cx("text-fg", big ? "text-[13px]" : "text-[12px]")} />
    </span>
  );
  const isPlaced = usePlaced();

  /** Every line posted for each player + market, best over and under at your books (built once). */
  const freeLadders = mode === "ladders" && !chrome.priced; // no edges: rungs are kept by how often they have hit
  const ladderMap = useMemo(() => {
    return ladderRows(evals, myBooks, freeLadders, mode === "ladders");
  }, [evals, myBooks, freeLadders, mode]);
  const ladderFor = (playerId: string, marketKey: string) => ladderMap.get(`${playerId}|${marketKey}`) ?? [];

  /** Ladders to Target: overs above the main line where several rungs still carry an edge. */
  const ladderMin = useApp((st) => st.grid.pvLadderMin ?? 15);
  const ladderTargets = useMemo(() => {
    const out: { r: MarketRow; rungs: AltStep[]; score: number }[] = [];
    for (const r of players.flat()) {
      if (r.e.market.binary) continue;
      const rungs = (ladderMap.get(`${r.e.player.id}|${r.e.market.key}`) ?? [])
        .filter((l) => l.line > r.e.line && l.over && (freeLadders ? isLadderRung(r.e, l.line) : l.over.edge * 100 >= ladderMin && l.over.p >= 0.08) && inRange(l.over.odds))
        .map((l) => l.over!);
      if (rungs.length < 2) continue;
      out.push({ r, rungs, score: rungs.reduce((a, x) => a + (freeLadders ? recentHit(r.e, x.line, "over").rate ?? 0 : x.edge), 0) });
    }
    return out.sort((a, b) => b.rungs.length - a.rungs.length || b.score - a.score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players, ladderMap, ladderMin, minOdds, maxOdds, freeLadders]);

  const myStars = useApp((st) => st.grid.pvStars) ?? NO_STARS;
  /** Main-line parlay legs at your books, inside the odds range. */
  const mainPool = useMemo(() => mainLegs(evals).filter((l) => myBooks.includes(l.book) && inRange(l.odds)), // eslint-disable-next-line react-hooks/exhaustive-deps
    [evals, myBooks, minOdds, maxOdds]);
  const starIds = useMemo(() => {
    if (hasStarList(sport)) { // the user's own star list
      const ids = new Set<string>(myStars);
      for (const rows of players) if (isStar(sport, rows[0].e.player.name)) ids.add(rows[0].e.player.id);
      return ids;
    }
    const groups = new Map<string, { id: string; v: number }[]>();
    for (const rows of players) {
      const pl = rows[0].e.player;
      const v = rankBy[pl.id]?.values;
      if (!v) continue;
      const pos = pl.pos.toUpperCase();
      const score = pos === "QB" ? (v.pass_yds ?? 0) : (v.rush_yds ?? 0) + (v.rec_yds ?? 0);
      const g = pos === "QB" || pos === "RB" || pos === "TE" ? pos : "WR";
      groups.set(g, [...(groups.get(g) ?? []), { id: pl.id, v: score }]);
    }
    const ids = new Set<string>(myStars);
    for (const list of groups.values()) {
      list.sort((a, b) => b.v - a.v);
      for (const x of list.slice(0, Math.max(3, Math.round(list.length * 0.2)))) if (x.v > 0) ids.add(x.id);
    }
    return ids;
  }, [players, rankBy, sport, myStars]);
  const limits = useApp((st) => st.settings.betLimits);
  const unitUsd = useApp((st) => st.settings.flatStakes?.[sport] ?? 20);
  /** Suggested stake for a card row: 1u on a play (at your edge floor), the ATD table for Anytime TD Yes, nothing below the floor. Never above your limit at the book. */
  const stakeOf = (r: MarketRow) => {
    if (!r.best || r.edge == null || r.offLine || r.edge < floorOf(r)) return null;
    const atd = isAtdYes(r.e.market.key, r.over ? "over" : "under");
    return { ...capStake(atd ? atdStake(r.best.odds, r.edge) : unitUsd, limits, sport, r.best.book), atd };
  };
  /** Ladder parlay legs: each target's rungs, at every book posting that line. */
  const ladderPool = useMemo(() => {
    const out: Leg[] = [];
    for (const { r, rungs } of ladderTargets) {
      const rows = ladderFor(r.e.player.id, r.e.market.key);
      for (const x of rungs) {
        const row = rows.find((l) => l.line === x.line);
        for (const b of row?.all ?? [])
          if (b.over) out.push({ e: b.over.e, label: `o${fmtLine(x.line)} ${r.e.market.label}`, book: b.book, odds: b.over.odds, p: b.over.p, edge: b.over.edge, type: "alt" });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ladderTargets, ladderMap]);
  // ---------- Anytime TD allocation: every ATD Yes above the ATD floor, staked from the user's table ----------
  const slip = useApp((st) => st.slip);
  const pick = useApp((st) => st.pick);
  const atdPool = useMemo(() => atdLegs(evals.filter((e) => e.market.key === "anytime_td" && !e.prop.alt)), [evals]);
  const [atdSort, setAtdSort] = useState<SortState>({ key: null, dir: -1 });
  const atdSp = sortControl(atdSort, setAtdSort, ["player", "cell"]);
  const AtdTable = (c: CardsChrome) => {
    const rows = atdRows;
    const atdUsd = (r: MarketRow) => capStake(atdStake(r.best!.odds, r.edge!), limits, sport, r.best!.book);
    const total = rows.reduce((n, r) => n + atdUsd(r).amt, 0);
    const ev = rows.reduce((n, r) => n + atdUsd(r).amt * r.edge!, 0);
    const open = rows.filter((r) => !slip[r.e.player.id]);
    return (
      <div className="@container mx-auto max-w-[1400px] pb-6 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> {c.priced ? `${rows.length} Anytime TD ${rows.length === 1 ? "Play" : "Plays"}` : "TD Allocation"}</h1>
            {c.priced && <p className="mt-1 text-[14px] text-muted"><b className="text-strong">{money(total)}</b> to allocate · <b className="text-pos">+{money(Math.round(ev * 100) / 100)}</b> expected profit</p>}
          </div>
          <DataStatus sport={sport} />
        </div>

        <div className="mt-5"><GameStrip slate={c.slate} bare /></div>
        {c.notice && <div className="mt-4">{c.notice}</div>}
        {c.priced && <UploadHint />}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {c.search}
          <label className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted" title="Only ATD Yes plays at or above this edge">
            ATD floor
            <input type="number" step={0.5} min={0} value={atdFloor * 100} onChange={(e) => setEdgePrefs({ atdThreshold: Math.max(0, +e.target.value || 0) })} className="w-10 bg-transparent text-right font-semibold text-fg outline-none" />%
          </label>
          <FiltersButton count={c.filterCount}>{c.filters}</FiltersButton>
          {c.priced && <AtdViewSwitch />}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {c.tools}
            <button disabled={!open.length} onClick={() => open.forEach((r) => { const o = toOpp(r); if (o) pick(toPick(o, settings)); })} className="h-9 rounded-lg border border-pos/60 px-3 text-[13px] font-semibold text-pos hover:bg-pos/10 disabled:opacity-40" title="Adds every ATD play to the slip for players who don't already have a pick">
              Pick all {open.length ? `(${open.length})` : ""}
            </button>
          </div>
        </div>

        {!c.priced ? <div className="mt-4"><LoadProjections page="TD Allocation" /></div> : (<div className="mt-4 flex flex-col gap-4">
        <AtdStakeTable bets={rows.map((r) => ({ e: r.e, odds: r.best!.odds, edge: r.edge!, usd: atdUsd(r).amt }))} />

        <div className="overflow-x-auto rounded-xl bg-panel">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line text-[12px] text-muted">
              <tr>
                <SortTh label="Player" {...atdSp("player")} align="left" className="px-4 py-2.5 text-left font-semibold" />
                <SortTh label="Hit %" {...atdSp("hit")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Fair" {...atdSp("fair")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Best Price" {...atdSp("price")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Liquidity" {...atdSp("money")} className="px-3 py-2.5 text-center font-semibold" title="Dollars available to bet at that price. Blank for sportsbooks and Polymarket" />
                <SortTh label="Edge" {...atdSp("edge")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Table Cell" {...atdSp("cell")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Stake" {...atdSp("stake")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Pick" {...atdSp("pick")} className="w-[78px] px-2 py-2.5 text-center font-semibold" />
                <SortTh label="Bet" {...atdSp("bet")} className="w-[96px] px-2 py-2.5 text-center font-semibold" title="Sort by book" />
                <SortTh label="Placed" {...atdSp("placed")} className="w-[64px] px-2 py-2.5 text-center font-semibold" />
              </tr>
            </thead>
            <tbody>
              {!rows.length && <tr><td colSpan={11} className="px-4 py-10 text-center text-muted">No Anytime TD plays at or above your {formatPct(atdFloor)} ATD floor. Upload projections or lower the floor.</td></tr>}
              {sortRows(rows, {
                player: (r) => r.e.player.name, hit: (r) => r.e.fair?.pOver, fair: (r) => (r.e.fair ? 1 / r.e.fair.pOver : null), price: (r) => oddsKey(r.best?.odds), money: (r) => r.best?.money,
                edge: (r) => r.edge, cell: (r) => { const [ri, ci] = atdCell(r.best!.odds, r.edge!); return ri * 100 + ci; }, stake: (r) => atdUsd(r).amt,
                pick: (r) => (slip[r.e.player.id]?.propId === r.e.prop.id ? 1 : 0), bet: (r) => r.best?.book,
                placed: (r) => (isPlaced(placedKey(r.e.prop.id, "over", r.e.line)) ? 1 : 0),
              }, atdSort).map((r) => {
                const o = toOpp(r);
                const [ri, ci] = atdCell(r.best!.odds, r.edge!);
                return (
                  <tr key={r.e.prop.id} className="border-t border-line hover:bg-panel-2/40">
                    <td className="px-4 py-2.5">
                      <div className="flex min-w-[210px] items-center gap-3.5">
                        <PlayerPhoto e={r.e} size={44} />
                        <div className="min-w-0">
                          <div className="truncate text-[15px] font-semibold text-strong">{r.e.player.name} <span className="text-[11px] font-normal text-dim">{r.e.player.pos}</span> <InjuryTag player={r.e.player} /></div>
                          <div className="text-[12.5px] text-muted"><Matchup e={r.e} size={16} /></div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 text-center tabular-nums text-fg">{r.e.fair ? `${(r.e.fair.pOver * 100).toFixed(1)}%` : "—"}</td>
                    <td className="px-3 text-center tabular-nums text-muted">{r.fair != null ? formatOdds(r.fair, fmt) : "—"}</td>
                    <td className="px-3"><span className="mx-auto block w-fit min-w-[150px]"><Price odds={r.best!.odds} book={r.best!.book} /></span></td>
                    <td className="px-3 text-center"><Liquidity money={r.best!.money} className="text-[13px]!" /></td>
                    <td className={cx("px-3 text-center text-[15px] font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge!)}</td>
                    <td className="px-3 text-center whitespace-nowrap text-[12px] text-muted">{ATD_TABLE[ri].odds}<br />Edge {ATD_EDGE_BANDS[ci]}</td>
                    <td className="px-3 text-center text-[15px] font-bold tabular-nums text-strong">{money(atdUsd(r).amt)}{atdUsd(r).max && <MaxTag />}</td>
                    <td className="px-2 text-center">{o && <PickButton o={o} compact />}</td>
                    <td className="px-2 text-center">{o && <BetLink p={toPick(o, settings)} />}</td>
                    <td className="px-2 text-center"><PlacedToggle k={placedKey(r.e.prop.id, "over", r.e.line)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </div>)}
      </div>
    );
  };

  /** Parlays page: legs from main lines, your plays at the edge floor, ladder rungs or Anytime TDs. */
  const parlaySrc = useApp((st) => st.grid.parlaySource);
  const src = parlayKind(parlaySrc, sport);
  const bet = useApp((st) => st.grid.pvBet) ?? NO_BET;
  const playsPool = useMemo(() => collectPlays(evals, { myBooks, floor, defFloor, alts: false, minOdds, maxOdds, atdFloor: sport === "NBA" ? null : atdFloor, keep: (e, side, line) => passesBet(e, side, line, bet) })
    .flatMap((pl): Leg[] => pl.books.map((b) => ({
      e: pl.e, book: b.book, odds: b.odds, p: pl.p, edge: b.edge,
      label: pl.e.market.binary ? `${pl.e.market.label} ${pl.side === "over" ? "Yes" : "No"}` : `${pl.side === "over" ? "o" : "u"}${fmtLine(pl.line)} ${pl.e.market.short}`,
    }))), [evals, myBooks, floor, defFloor, minOdds, maxOdds, sport, atdFloor, bet]);
  const SOURCES: [ParlayKind, string, string][] = [
    ["main", "Main Lines", "Every main line with a positive edge, either side, at each book's own line."],
    ["ladder", "Alt Lines", "Overs above the main line from the Ladders list."],
    ...(sport === "NBA" ? [] : [["atd", "ATD", "Anytime TD Yes at each book."] as [ParlayKind, string, string]]),
  ];
  /** Build mode: main lines, alt lines and Anytime TDs in one list, so a parlay can mix them. */
  /** Every posted line (every rung, over and under) at every book you use; the builder filters by edge and hit. */
  const allLegs = useMemo((): Leg[] => {
    const mainLine = new Map(players.flat().map((r) => [`${r.e.player.id}|${r.e.market.key}`, r.e.line]));
    return boardLegs(evals, ladderMap, mainLine, myBooks);
  }, [evals, myBooks, ladderMap, players]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const buildLegs = useMemo(() => allLegs.filter((l) => inRange(l.odds)), [allLegs, minOdds, maxOdds]);
  /** The legs in your parlay, from the whole board: changing the market, games or search never drops them. */
  const buildPicks = useApp((st) => st.grid.pvBuildPicks);
  const pickedLegs = useMemo((): Leg[] => {
    if (mode !== "parlays" || !buildPicks?.length) return [];
    const who = new Set(buildPicks.map((id) => id.slice(0, id.indexOf("|"))));
    const theirs = boardEvals.filter((e) => who.has(e.player.id));
    const mainLine = new Map(theirs.filter((e) => !e.prop.alt).map((e) => [`${e.player.id}|${e.market.key}`, e.line]));
    return boardLegs(theirs, ladderRows(theirs, myBooks), mainLine, myBooks);
  }, [mode, buildPicks, boardEvals, myBooks]);
  /** Every line for the players a name search matches, even in games you haven't selected. */
  const findLegs = useCallback((name: string): Leg[] => {
    const theirs = searchEvals.filter((e) => e.player.name.toLowerCase().includes(name));
    const mainLine = new Map(theirs.filter((e) => !e.prop.alt).map((e) => [`${e.player.id}|${e.market.key}`, e.line]));
    return boardLegs(theirs, ladderRows(theirs, myBooks), mainLine, myBooks).filter((l) => inRange(l.odds)); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchEvals, myBooks, minOdds, maxOdds]);
  const ParlaysTab = () => (
    <>
      {src === "atd" ? <ParlayBoard key="atd" kind="atd" sources={SOURCES} chrome={chrome} pool={atdPool} buildFrom={buildLegs} priceFrom={pickedLegs} findLegs={findLegs} buildStars={hasStarList(sport) ? starIds : undefined} books={myBooks} fmt={fmt} />
        : src === "ladder" ? <ParlayBoard key="ladder" kind="ladder" sources={SOURCES} chrome={chrome} pool={ladderPool} buildFrom={buildLegs} priceFrom={pickedLegs} findLegs={findLegs} buildStars={hasStarList(sport) ? starIds : undefined} books={myBooks} fmt={fmt} stars={starIds} />
        : <ParlayBoard key="main" kind="main" sources={SOURCES} chrome={chrome} pool={mainPool} buildFrom={buildLegs} priceFrom={pickedLegs} findLegs={findLegs} buildStars={hasStarList(sport) ? starIds : undefined} playsPool={playsPool} playsHelp="Only uses legs from your Plays page." books={myBooks} fmt={fmt} stars={hasStarList(sport) ? starIds : undefined} />}
    </>
  );

  const simulate = (r: MarketRow) => {
    const lad = ladderFor(r.e.player.id, r.e.market.key).find((l) => l.line === r.e.line);
    const args = { name: r.e.player.name, pos: r.e.player.pos, values: projections[r.e.player.id]?.values, market: r.e.market.key, line: r.e.line, over: lad?.over?.odds, under: lad?.under?.odds };
    return sport === "NBA" ? simulatorHref(args) : nflSimulatorHref(args);
  };
  if (mode === "ladders")
    return <Ladders {...chrome} ladders={ladderTargets} fmt={fmt} altOpp={altOpp} ladderFor={ladderFor} starIds={starIds} simulate={simulate} />;
  if (mode === "player")
    return <PlayerCards {...chrome} players={players} fmt={fmt} inEdge={inEdge} floorOf={floorOf} stakeOf={stakeOf} toOpp={toOpp} altOpp={altOpp} ladderFor={ladderFor} rungsFor={rungsFor} starIds={starIds} simulate={simulate} />;

  if (mode === "td")
    return sport !== "NBA" ? AtdTable(chrome) : (
      <div className="rounded-xl bg-panel p-10 text-center text-muted">TD Allocation is for NFL and CFB. Switch sport to see Anytime TD plays.</div>
    );

  return ParlaysTab();
}
