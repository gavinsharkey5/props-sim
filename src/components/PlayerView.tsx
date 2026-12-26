"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/store/app";
import Link from "next/link";
import { formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import { BetLink, PickButton, PlacedToggle, Slip, placedKey, toPick, usePlaced } from "./edges/common";
import ParlayBoard, { atdLegs, mainLegs, type Leg } from "./ParlayBoard";
import { collectPlays, oneBetPerGroup } from "@/lib/plays";
import { isNflStar } from "@/lib/stars";
import type { EvalProp, Side } from "@/lib/evaluate";
import { ATD_EDGE_BANDS, ATD_TABLE, atdCell, atdStake, isAtdYes } from "@/lib/atd";
import { resolveSet } from "@/lib/projections";
import { nflSimulatorHref } from "@/lib/nflSim/link";
import { simulatorHref } from "@/lib/nbaSim/link";
import { BookBadge, Headshot, TeamLogo, cx, fmtDay, fmtLine, fmtTime } from "./ui";
import ModelChips from "./model/ModelChips";
import { SortTh, oddsKey, sortControl, sortRows, type SortState } from "./sortable";

interface MarketRow {
  e: EvalProp;
  over: boolean;
  lean: string;
  edge: number | null;
  fair: number | null;
  best?: { book: string; odds: number; line: number };
  bookCount: number;
  alts: AltStep[]; // alt lines (both sides) clearing the alt floor
}

interface AltStep { e: EvalProp; side: Side; line: number; book: string; odds: number; edge: number; p: number; books: number }
const NO_STARS: string[] = [];
/** "[logo] CLE vs [logo] ATL" */
function Matchup({ e, size = 14 }: { e: EvalProp; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <TeamLogo team={e.team} size={size} /><span>{e.team.abbr}</span>
      <span className="text-dim">{e.game.homeId === e.team.id ? "vs" : "@"}</span>
      <TeamLogo team={e.opp} size={size} /><span>{e.opp.abbr}</span>
    </span>
  );
}
interface BookRung { book: string; over?: AltStep; under?: AltStep }
interface LadderRow { line: number; over?: AltStep; under?: AltStep; all: BookRung[] }


/** One block per player with every market listed underneath, best edge first; overlapping plays flagged. */
export interface ToolbarSlots { main: HTMLElement | null; more: HTMLElement | null; showMore?: boolean }
const pc = "flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-panel px-3 text-[13px] text-muted";

export default function PlayerView({ evals, fmt, mode = "player", slots }: { evals: EvalProp[]; fmt: OddsFormat; mode?: "player" | "ladders" | "td" | "parlays"; slots?: ToolbarSlots }) {
  // Filters render into the Grid toolbar when it gives us slots; on their own row otherwise
  const Portal = (el: HTMLElement | null | undefined, node: React.ReactNode) => (el ? createPortal(node, el) : slots ? null : <div className="mb-2 flex flex-wrap items-center gap-2">{node}</div>);
  const floor = useApp((st) => st.edgePrefs.threshold) / 100; // edge floor, e.g. 22.5%
  const atdFloor = useApp((st) => st.edgePrefs.atdThreshold ?? 1) / 100; // Anytime TD "Yes" has its own floor
  const floorOf = (r: { e: EvalProp; over: boolean }) => (isAtdYes(r.e.market.key, r.over ? "over" : "under") ? atdFloor : floor);
  const maxEdgePct = useApp((st) => st.grid.pvMaxEdge ?? null);
  const showFair = useApp((st) => !!st.grid.pvShowFair);
  const slipCount = useApp((st) => Object.keys(st.slip).length); // ladder panel: fair odds columns
  const sport = useApp((st) => st.sport);
  const projSets = useApp((st) => st.projectionSets);
  const activeSetId = useApp((st) => st.activeSet[st.sport]);
  const projections = useMemo(() => resolveSet(activeSetId, projSets), [activeSetId, projSets]);
  const inEdge = (r: { e: EvalProp; over: boolean; edge: number | null }) => (r.edge ?? 0) >= floorOf(r) && (maxEdgePct == null || (r.edge ?? 0) * 100 <= maxEdgePct);
  const minOdds = useApp((st) => st.grid.pvMinOdds ?? null);
  const maxOdds = useApp((st) => st.grid.pvMaxOdds ?? null);
  const setGrid = useApp((st) => st.setGrid);
  const setEdgePrefs = useApp((st) => st.setEdgePrefs);
  const inRange = (o: number) => (minOdds == null || o >= minOdds) && (maxOdds == null || o <= maxOdds);
  const ap = useApp((st) => st.altPrefs);
  const setAltPrefs = useApp((st) => st.setAltPrefs);
  const allMyBooks = useApp((st) => st.settings.myBooks);
  const hiddenBooks = useApp((st) => st.grid.pvHiddenBooksBy?.[st.sport] ?? st.grid.pvHiddenBooks) ?? NO_STARS; // per sport
  const hiddenByAll = useApp((st) => st.grid.pvHiddenBooksBy);
  const setHidden = (list: string[]) => setGrid({ pvHiddenBooksBy: { ...hiddenByAll, [sport]: list } });
  const myBooks = useMemo(() => allMyBooks.filter((b) => !hiddenBooks.includes(b)), [allMyBooks, hiddenBooks]); // books shown on this page
  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set()); // collapsed by default
  const [open, setOpen] = useState<Set<string>>(new Set()); // "show markets under 5%" within an expanded card
  const toggleCard = (id: string) => setExpandedCards((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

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
          if (b.line === ml || (ml != null && b.line < ml) || !myBooks.includes(b.book)) continue; // only rungs above the main line
          if (b.liquidity != null && b.liquidity < 10) continue;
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
  }, [evals, myBooks, ap, minOdds, maxOdds]);

  const players = useMemo(() => {
    const by = new Map<string, MarketRow[]>();
    for (const e of evals) {
      if (e.prop.alt) continue;
      const over = e.side === "over";
      // every main-market book, including books whose main line differs from the consensus (Fanatics o160.5 vs 165.5);
      // each is priced at its own line, so the best is picked by edge, not raw odds
      const bks = e.books
        .filter((b) => myBooks.includes(b.book) && (over ? b.over : b.under) != null)
        .map((b) => ({ book: b.book, line: b.line, odds: (over ? b.over : b.under)!, edge: (over ? b.edgeOver : b.edgeUnder) ?? null, p: (over ? b.pOver : b.pUnder) ?? null }))
        .filter((b) => inRange(b.odds))
        .sort((a, b) => (b.edge ?? -9) - (a.edge ?? -9) || b.odds - a.odds);
      if (!bks.length && (minOdds != null || maxOdds != null) && !altsBy.get(`${e.player.id}|${e.market.key}`)?.length) continue; // nothing inside the odds range
      const row: MarketRow = {
        e, over,
        lean: e.market.binary ? (over ? "Yes" : "No") : `${over ? "o" : "u"}${fmtLine(bks[0]?.line ?? e.line)}`,
        edge: bks[0]?.edge ?? null,
        fair: bks[0] && bks[0].line !== e.line && bks[0].p != null ? probToAmerican(bks[0].p) : e.fair ? (over ? e.fair.over : e.fair.under) : null,
        best: bks[0] ? { book: bks[0].book, odds: bks[0].odds, line: bks[0].line } : undefined,
        bookCount: bks.length,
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
  }, [evals, minOdds, maxOdds, altsBy, myBooks]);

  const kellyMult = useApp((st) => st.settings.kellyFraction);
  const toOpp = (r: MarketRow): EdgeOpp | null => {
    if (!r.best || r.edge == null || !r.e.fair) return null;
    const side = r.over ? "over" : "under";
    const line = r.best.line;
    const bp = line === r.e.line ? null : r.e.books.find((b) => b.book === r.best!.book && b.line === line);
    const p = (bp ? (r.over ? bp.pOver : bp.pUnder) : null) ?? (r.over ? r.e.fair.pOver : r.e.fair.pUnder);
    return {
      key: `${r.e.prop.id}|${side}`, e: r.e, side, line, book: r.best.book, odds: r.best.odds, edge: r.edge, p,
      kelly: kellyFraction(r.best.odds, p) * kellyMult, altCount: 0, label: oppLabel(r.e, side, line), bookCount: r.bookCount,
    };
  };
  const altOpp = (a: AltStep): EdgeOpp => ({
    key: `${a.e.prop.id}|${a.side}|${a.line}`, e: a.e, side: a.side, line: a.line, book: a.book, odds: a.odds, edge: a.edge, p: a.p,
    kelly: kellyFraction(a.odds, a.p) * kellyMult, altCount: 0, label: oppLabel(a.e, a.side, a.line), bookCount: a.books,
  });
  const altEdgeCls = (x: number) => (x >= 0.5 ? "text-up" : x >= 0.25 ? "text-pos" : "text-fg");
  const altTotal = players.reduce((n, rows) => n + rows.reduce((m, r) => m + r.alts.length, 0), 0);
  const topPlays = useMemo(
    () => oneBetPerGroup(players.flatMap((rows) => rows.filter(inEdge))).sort((a, b) => (b.edge ?? 0) - (a.edge ?? 0)), // one bet per player per group (Rush Yds vs Rush Att)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [players, floor, atdFloor, maxEdgePct],
  );
  const atdRows = useMemo(
    () => players.flatMap((rows) => rows.filter((r) => r.e.market.key === "anytime_td" && r.over && r.best && r.edge != null && inEdge(r)))
      .sort((a, b) => atdStake(b.best!.odds, b.edge!) - atdStake(a.best!.odds, a.edge!) || b.edge! - a.edge!),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [players, atdFloor, maxEdgePct],
  );
  const settings = useApp((st) => st.settings);
  const jumpTo = (id: string) => {
    setExpandedCards((s) => new Set(s).add(id));
    requestAnimationFrame(() => document.getElementById(`pv-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const MIN_SHOW = 0.05; // markets below this edge are folded away
  const edgeCls = (x: number | null) => (x == null ? "text-dim" : x >= 0.2 ? "text-up" : x > 0 ? "text-fg" : "text-down");

  // ---------- alt-line layouts ----------
  const heat = (x: number) => (x >= 0.5 ? "bg-pos/25" : x >= 0.35 ? "bg-pos/15" : x >= 0.2 ? "bg-pos/[0.08]" : "");
  const sideCls = (over: boolean) => (over ? "text-pos" : "text-neg");
  const projTxt = (r: MarketRow) => (r.e.projection == null ? "—" : r.e.market.binary ? `${(r.e.projection * 100).toFixed(0)}%` : r.e.projection.toFixed(1));

  const MarketName = ({ r, rows }: { r: MarketRow; rows: MarketRow[] }) => {
    const star = rows.indexOf(r) === 0 && (r.edge ?? 0) > 0;
    return (
      <span className="block truncate font-medium text-strong" title={r.e.market.label}>{star && <span className="mr-1.5 text-yellow-400">★</span>}{r.e.market.label}</span>
    );
  };
  const Price = ({ odds, book, big, center, iconOnly }: { odds: number; book: string; big?: boolean; center?: boolean; iconOnly?: boolean }) => (
    <span className={cx("flex items-center gap-2 whitespace-nowrap", center && "justify-center")}>
      <span className={cx(center ? "" : "w-12 text-right", " font-bold tabular-nums text-strong", big ? "text-[15px]" : "text-[13px]")}>{formatOdds(odds, fmt)}</span>
      <BookBadge book={book} size="sm" iconOnly={iconOnly} className={cx("text-fg", big ? "text-[13px]" : "text-[12px]")} />
    </span>
  );
  const isPlaced = usePlaced();
  const placedSet = useApp((st) => st.placed);
  const placedPlayers = useMemo(() => {
    const ids = new Set<string>();
    const byProp = new Map(evals.map((e) => [e.prop.id, e.player.id]));
    for (const k of Object.keys(placedSet ?? {})) if (isPlaced(k)) { const pid = byProp.get(k.split("|")[0]); if (pid) ids.add(pid); }
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placedSet, evals]);
  const MainPick = ({ r }: { r: MarketRow }) => {
    const o = toOpp(r);
    if (!o) return null;
    const k = placedKey(r.e.prop.id, o.side, o.line);
    return <span className="flex items-center justify-center gap-1">{(r.edge ?? 0) > 0 || isPlaced(k) ? <PickButton o={o} compact /> : null}<PlacedToggle k={k} /></span>;
  };


  /** Every line posted for each player + market, best over and under at your books (built once). */
  const ladderMap = useMemo(() => {
    const all = new Map<string, Map<number, LadderRow>>();
    for (const e of evals) {
      const pm = `${e.player.id}|${e.market.key}`;
      const by = all.get(pm) ?? new Map<number, LadderRow>();
      all.set(pm, by);
      for (const b of e.books) {
        if (!myBooks.includes(b.book) || (b.liquidity != null && b.liquidity < 10)) continue;
        const row = by.get(b.line) ?? { line: b.line, all: [] };
        let br = row.all.find((x) => x.book === b.book); // a book can post the same line twice (main + alt feed)
        if (!br) { br = { book: b.book }; row.all.push(br); }
        for (const side of ["over", "under"] as Side[]) {
          const odds = side === "over" ? b.over : b.under, edge = side === "over" ? b.edgeOver : b.edgeUnder, p = side === "over" ? b.pOver : b.pUnder;
          if (odds == null || edge == null || p == null) continue;
          if (!br[side] || odds > br[side]!.odds) br[side] = { e, side, line: b.line, book: b.book, odds, edge, p, books: 1 };
          const cur = row[side];
          if (!cur) row[side] = { e, side, line: b.line, book: b.book, odds, edge, p, books: 1 };
          else if (odds > cur.odds) Object.assign(cur, { e, book: b.book, odds, edge, p });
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
  }, [evals, myBooks]);
  const ladderFor = (playerId: string, marketKey: string) => ladderMap.get(`${playerId}|${marketKey}`) ?? [];

  /** Ladders to Target: overs above the main line where several rungs still carry an edge. */
  const ladderMin = useApp((st) => st.grid.pvLadderMin ?? 15);
  const ladderTargets = useMemo(() => {
    const out: { r: MarketRow; rungs: AltStep[]; score: number }[] = [];
    for (const r of players.flat()) {
      if (r.e.market.binary) continue;
      const rungs = (ladderMap.get(`${r.e.player.id}|${r.e.market.key}`) ?? [])
        .filter((l) => l.line > r.e.line && l.over && l.over.edge * 100 >= ladderMin && l.over.p >= 0.08 && inRange(l.over.odds))
        .map((l) => l.over!);
      if (rungs.length < 2) continue;
      out.push({ r, rungs, score: rungs.reduce((a, x) => a + x.edge, 0) });
    }
    return out.sort((a, b) => b.rungs.length - a.rungs.length || b.score - a.score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players, ladderMap, ladderMin, minOdds, maxOdds]);

  /** Star Plays: main-line edges below the floor for the top players at each position (plus ones you star). */
  const starMin = useApp((st) => st.grid.pvStarMin ?? 2);
  const myStars = useApp((st) => st.grid.pvStars) ?? NO_STARS;
  const asideTab = useApp((st) => st.grid.pvAsideTab ?? "top");
  /** Main-line parlay legs at your books, inside the odds range. */
  const mainPool = useMemo(() => mainLegs(evals).filter((l) => myBooks.includes(l.book) && inRange(l.odds)), // eslint-disable-next-line react-hooks/exhaustive-deps
    [evals, myBooks, minOdds, maxOdds]);
  const starIds = useMemo(() => {
    if (sport === "NFL") { // the user's own star list
      const ids = new Set<string>(myStars);
      for (const rows of players) if (isNflStar(rows[0].e.player.name)) ids.add(rows[0].e.player.id);
      return ids;
    }
    const groups = new Map<string, { id: string; v: number }[]>();
    for (const rows of players) {
      const pl = rows[0].e.player;
      const v = projections[pl.id]?.values;
      if (!v) continue;
      const pos = pl.pos.toUpperCase();
      const score = sport === "NBA" ? (v.pts ?? 0) + 1.2 * (v.reb ?? 0) + 1.5 * (v.ast ?? 0)
        : pos === "QB" ? (v.pass_yds ?? 0) : (v.rush_yds ?? 0) + (v.rec_yds ?? 0);
      const g = sport === "NBA" ? "all" : pos === "QB" || pos === "RB" || pos === "TE" ? pos : "WR";
      groups.set(g, [...(groups.get(g) ?? []), { id: pl.id, v: score }]);
    }
    const ids = new Set<string>(myStars);
    for (const list of groups.values()) {
      list.sort((a, b) => b.v - a.v);
      for (const x of list.slice(0, Math.max(3, Math.round(list.length * 0.2)))) if (x.v > 0) ids.add(x.id);
    }
    return ids;
  }, [players, projections, sport, myStars]);
  const starPlays = useMemo(
    () => oneBetPerGroup(players.flat().filter((r) => starIds.has(r.e.player.id) && !r.e.market.binary && r.edge != null && r.edge * 100 >= starMin && r.edge < floorOf(r))).sort((a, b) => (b.edge ?? 0) - (a.edge ?? 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [players, starIds, starMin, floor],
  );
  const toggleStar = (id: string) => setGrid({ pvStars: myStars.includes(id) ? myStars.filter((x) => x !== id) : [...myStars, id] });
  const [sel, setSel] = useState<string | null>(null); // Side Panel: selected player|market
  const [cardSort, setCardSort] = useState<SortState>({ key: null, dir: -1 }); // one sort for every card's markets
  const cardSp = sortControl(cardSort, setCardSort, ["market", "bet"]);
  const [openRungs, setOpenRungs] = useState<Set<number>>(new Set()); // ladder lines expanded to every book
  const allBooks = useApp((st) => st.grid.pvAllBooks ?? false);
  useEffect(() => setOpenRungs(new Set()), [sel]);
  const toggleRung = (line: number) => setOpenRungs((cur) => { const n = new Set(cur); if (n.has(line)) n.delete(line); else n.add(line); return n; });

  const unitUsd = useApp((st) => st.settings.flatStakes?.[sport] ?? 20);
  /** Suggested stake for a card row: 1u on a play (at your edge floor), the ATD table for Anytime TD Yes, nothing below the floor. */
  const stakeOf = (r: MarketRow) => {
    if (!r.best || r.edge == null || r.edge < floorOf(r)) return null;
    return isAtdYes(r.e.market.key, r.over ? "over" : "under") ? { amt: atdStake(r.best.odds, r.edge), atd: true } : { amt: unitUsd, atd: false };
  };
  /** Side Panel: click a market; its full ladder (every line, over and under) opens in the open space. */
  const PaneRows = ({ rows, shown }: { rows: MarketRow[]; shown: MarketRow[] }) => (
    <table className="w-full table-fixed text-[14px]">
      <colgroup><col /><col className={sel ? "w-12" : "w-14"} /><col className={sel ? "w-24" : "w-24"} /><col className={sel ? "w-[84px]" : "w-24"} /><col className={sel ? "w-[92px]" : "w-[150px]"} /><col className={sel ? "w-14" : "w-[60px] min-[1580px]:w-[72px]"} /><col className={sel ? "w-14" : "w-[88px] min-[1580px]:w-[136px]"} /><col className="w-[104px]" /></colgroup>
      <thead>
        <tr className="text-center text-[11px] font-semibold uppercase tracking-wider text-dim">
          {([["market", "Market"], ["proj", "Proj"], ["bet", "Bet"], ["edge", "Edge"], ["price", "Price"], ["stake", "Stake"], ["alts", sel ? "Alts" : `Alts ${ap.threshold}%+`], ["pick", "Pick"]] as const)
            .map(([k, l]) => <SortTh key={k} label={l} {...cardSp(k)} className="px-3 py-2 font-semibold" />)}
        </tr>
      </thead>
      <tbody>
        {sortRows(shown, {
          market: (r) => r.e.market.label, proj: (r) => r.e.projection, bet: (r) => r.lean, edge: (r) => r.edge, price: (r) => oddsKey(r.best?.odds),
          stake: (r) => stakeOf(r)?.amt, alts: (r) => (r.alts.length ? Math.max(...r.alts.map((a) => a.edge)) : null),
          pick: (r) => (slip[r.e.player.id]?.propId === r.e.prop.id ? 1 : 0),
        }, cardSort).map((r) => {
          const k = `${r.e.player.id}|${r.e.market.key}`;
          return (
            <tr key={r.e.prop.id} onClick={() => setSel(k)} className={cx("cursor-pointer border-t border-line/50 hover:bg-panel-2/50", sel === k && "bg-warn/10 outline outline-1 outline-warn/40")}>
              <td className={cx(sel ? "px-1.5" : "px-3", "py-2.5 text-center")}><MarketName r={r} rows={rows} /></td>
              <td className={cx(sel ? "px-1.5" : "px-3", "text-center tabular-nums text-fg")}>{projTxt(r)}</td>
              <td className={cx(sel ? "px-1.5" : "px-3", "text-center")}><span className={cx("whitespace-nowrap font-semibold", sideCls(r.over))}>{r.lean}</span></td>
              <td className={cx(sel ? "px-1.5" : "px-3", "text-center")}><span className={cx("font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</span></td>
              <td className={cx(sel ? "px-1.5" : "px-3", "text-center")}>{r.best ? <span title={r.best.book}><Price odds={r.best.odds} book={r.best.book} big center iconOnly={!!sel} /></span> : <span className="text-dim">—</span>}</td>
              <td className={cx(sel ? "px-1.5" : "px-3", "text-center")}>
                {(() => {
                  const st = stakeOf(r);
                  if (!st) return <span className="text-dim" title="Below your edge floor, so no stake is suggested">—</span>;
                  const m = `$${st.amt % 1 ? st.amt.toFixed(2) : st.amt}`;
                  return (
                    <span className="inline-flex flex-col items-center leading-tight" title={st.atd ? "From your Anytime TD stake table" : `1 unit (${m})`}>
                      <span className="font-bold tabular-nums text-strong">{m}</span>
                      {!sel && <span className="text-[10px] text-dim">{st.atd ? "ATD table" : "1u"}</span>}
                    </span>
                  );
                })()}
              </td>
              <td className={cx(sel ? "px-1.5" : "px-3", "text-center text-[12px]")}>
                {r.alts.length ? (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-warn/50 bg-warn/15 px-2 py-0.5 font-semibold text-warn" title={`${r.alts.length} alt line${r.alts.length > 1 ? "s" : ""} at ${ap.threshold}%+ edge: click to see them`}>
                    {sel ? <>{r.alts.length} ›</> : <>{r.alts.length} alt{r.alts.length > 1 ? "s" : ""} · <b className="tabular-nums">{formatPct(Math.max(...r.alts.map((a) => a.edge)))}</b> ›</>}
                  </span>
                ) : <span className="text-dim">—</span>}
              </td>
              <td className={cx(sel ? "px-1.5" : "px-3", "text-center")} onClick={(ev) => ev.stopPropagation()}><MainPick r={r} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  const SidePanel = () => {
    const r = sel ? players.flat().find((x) => `${x.e.player.id}|${x.e.market.key}` === sel) : undefined;
    if (!r) return (
      <div className="rounded-xl border border-dashed border-line p-8 text-center text-[13px] text-muted">
        Click any market on the left to see its full ladder here: every line, Over and Under, with the price, hit chance and edge at your best book.
      </div>
    );
    const fairOf = (p?: number) => (p == null || p <= 0 || p >= 1 ? "—" : formatOdds(probToAmerican(p), fmt));
    const cols = "grid-cols-[66px_36px_minmax(0,1fr)_minmax(0,1fr)]";
    const lad = ladderFor(r.e.player.id, r.e.market.key).filter((l) => l.line >= r.e.line); // main line and up
    const Cell = ({ s }: { s?: AltStep }) => s ? (
      <div className={cx("grid grid-cols-[1fr_66px_auto] items-center gap-1 rounded-md px-1.5 py-1", heat(s.edge))}>
        <span className="flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap font-bold tabular-nums text-strong">{formatOdds(s.odds, fmt)}<BookBadge book={s.book} size="sm" iconOnly /></span>
        {showFair
          ? <span className="text-right font-semibold tabular-nums text-fg" title={`Edge ${formatPct(s.edge)}`}>{fairOf(s.p)}</span>
          : <span className={cx("text-right font-bold tabular-nums", s.edge >= ap.threshold / 100 ? altEdgeCls(s.edge) : s.edge > 0 ? "text-muted" : "text-down")}>{formatPct(s.edge)}</span>}
        <span className="flex items-center gap-1">{s.edge >= ap.threshold / 100 && s.p * 100 >= ap.minProb ? <PickButton o={altOpp(s)} compact /> : <span className="w-[62px]" />}{(() => { const k = placedKey(s.e.prop.id, s.side, s.line); const sp = slip[s.e.player.id]; return isPlaced(k) || (sp && sp.propId === s.e.prop.id && sp.side === s.side && sp.line === s.line) ? <PlacedToggle k={k} /> : null; })()}</span>
      </div>
    ) : <div className="px-2 text-dim">—</div>;
    return (
      <div className="overflow-hidden rounded-xl border border-warn/30 bg-panel">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Headshot name={r.e.player.name} color={r.e.team.color} size={34} src={r.e.player.headshot} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold text-strong">{r.e.player.name}</div>
            <div className="truncate text-[13px] font-semibold text-pos">{r.e.market.label}</div>
            <div className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">Proj <b className="text-fg">{projTxt(r)}</b> · main line {fmtLine(r.e.line)} · <Matchup e={r.e} /></div>
          </div>
          {(() => {
            const best = (side: Side) => lad.find((l) => l.line === r.e.line)?.[side]?.odds;
            const args = { name: r.e.player.name, pos: r.e.player.pos, values: projections[r.e.player.id]?.values, market: r.e.market.key, line: r.e.line, over: best("over"), under: best("under") };
            const href = sport === "NBA" ? simulatorHref(args) : nflSimulatorHref(args);
            return href ? <Link href={href} className="rounded-md border border-line px-2 py-1 text-[12px] font-semibold text-pos hover:border-pos">Simulate ↗</Link> : null;
          })()}
          <button onClick={() => { setGrid({ pvAllBooks: !allBooks }); setOpenRungs(new Set()); }} title="Show every book's price under each line"
            className={cx("rounded-md border px-2 py-1 text-[12px] font-semibold", allBooks ? "border-pos/60 bg-pos/15 text-pos" : "border-line text-muted hover:text-fg")}>All books</button>
          <button onClick={() => setGrid({ pvShowFair: !showFair })} title={showFair ? "Showing fair odds: click to show edge %" : "Showing edge %: click to show fair odds"}
            className={cx("rounded-md border px-2 py-1 text-[12px] font-semibold", showFair ? "border-pos/60 bg-pos/15 text-pos" : "border-line text-muted hover:text-fg")}>Fair</button>
          <button onClick={() => setSel(null)} className="text-dim hover:text-fg">✕</button>
        </div>
        <div className={cx("grid gap-x-2 border-b border-line px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-dim", cols)}>
          <span>Line</span><span className="text-right">Hit O</span>
          <span className="text-pos">Over · Price · {showFair ? "Fair" : "Edge"}</span>
          <span className="text-neg">Under · Price · {showFair ? "Fair" : "Edge"}</span>
        </div>
        <div className="max-h-[calc(100vh-330px)] min-h-[200px] overflow-y-auto overscroll-contain">
          {lad.map((l) => {
            const open = allBooks !== openRungs.has(l.line);
            return (
              <div key={l.line} className="border-t border-line/40">
                <div className={cx("grid items-center gap-x-2", cols, "px-3 py-1 text-[13px]", l.line === r.e.line && "bg-panel-2/70 shadow-[inset_3px_0_0_var(--color-pos)]")}>
                  <button onClick={() => toggleRung(l.line)} className="flex items-center gap-1 text-left font-semibold text-fg hover:text-pos" title={open ? "Hide books" : `Show all ${l.all.length} books at this line`}>
                    <span className={cx("text-[10px] text-dim transition-transform", open && "rotate-90")}>▸</span>{fmtLine(l.line)}{l.line === r.e.line && <span className="text-[9px] font-bold uppercase text-pos" title="Main line">M</span>}
                  </button>
                  <span className="text-right tabular-nums text-muted">{l.over ? `${(l.over.p * 100).toFixed(0)}%` : "—"}</span>
                  <Cell s={l.over} />
                  <Cell s={l.under} />
                </div>
                {open && (
                  <div className="border-t border-dashed border-line/60 bg-bg/50 py-0.5">
                    {l.all.map((b) => (
                      <div key={b.book} className={cx("grid items-center gap-x-2", cols, "px-3 py-0.5 text-[12px]")}>
                        <span className="col-span-2 flex min-w-0 items-center gap-1.5 truncate pl-3 text-muted"><BookBadge book={b.book} size="sm" /></span>
                        <Cell s={b.over} />
                        <Cell s={b.under} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const ladView = "list" as "list" | "parlays"; // ladder parlays live on the Parlays page
  const ladStarsOnly = useApp((st) => st.grid.pvLadStarsOnly ?? true);
  /** Ladders list: your stars first (or only), then most rungs. */
  const ladderList = useMemo(() => {
    const isStar = (x: { r: MarketRow }) => starIds.has(x.r.e.player.id);
    const list = ladStarsOnly ? ladderTargets.filter(isStar) : ladderTargets;
    return [...list].sort((a, b) => Number(isStar(b)) - Number(isStar(a)) || b.rungs.length - a.rungs.length || b.score - a.score);
  }, [ladderTargets, starIds, ladStarsOnly]);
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
  const LaddersTab = () => (
    <div className="flex items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
          <h2 className="text-[15px] font-bold uppercase tracking-wide text-warn">Ladders to Target <span className="text-fg">{ladderList.length}</span></h2>
          <label className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1" title="Rungs above the main line with at least this edge (and an 8%+ chance to hit)">
            Rungs ≥
            <input type="number" step={2.5} min={0} value={ladderMin} onChange={(e) => setGrid({ pvLadderMin: Math.max(0, +e.target.value || 0) })} className="w-12 bg-transparent font-semibold text-fg outline-none" />%
          </label>
          {ladView === "list" && (
            <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-warn/50 px-2 py-1 text-warn" title="Only show ladders for players on your star list (stars are always listed first)">
              <input type="checkbox" checked={ladStarsOnly} onChange={(e) => setGrid({ pvLadStarsOnly: e.target.checked })} /> ★ Stars only
            </label>
          )}
          <span className="text-dim">Overs above the main line with 2+ rungs at this edge. Stars first. Click one to open its full ladder.</span>
        </div>
        {ladView === "parlays" ? <ParlayBoard kind="ladder" pool={ladderPool} books={myBooks} fmt={fmt} stars={starIds} /> : ladderList.length === 0 ? (
          <div className="rounded-xl border border-line bg-panel px-4 py-8 text-center text-[13px] text-muted">No {ladStarsOnly ? "star " : ""}ladders with 2+ rungs at {ladderMin}%+.{ladStarsOnly && " Untick ★ Stars only to see everyone."}</div>
        ) : (
          <div className={cx("grid gap-3", sel ? "grid-cols-1 min-[1660px]:grid-cols-2" : "grid-cols-1 xl:grid-cols-2 min-[1660px]:grid-cols-3")}>
            {ladderList.map(({ r, rungs }) => {
              const k = `${r.e.player.id}|${r.e.market.key}`;
              return (
                <button key={k} onClick={() => setSel(sel === k ? null : k)} className={cx("rounded-xl border bg-panel px-4 py-3 text-left hover:border-warn/60", sel === k ? "border-warn/70 bg-warn/5" : "border-line")}>
                  <div className="flex items-center gap-2.5">
                    <span className="relative shrink-0">
                      <Headshot name={r.e.player.name} color={r.e.team.color} size={34} src={r.e.player.headshot} />
                      <span className="absolute -bottom-1 -right-1 rounded-full bg-panel p-px"><TeamLogo team={r.e.team} size={14} /></span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-semibold text-strong">{r.e.player.name}{starIds.has(r.e.player.id) && <span className="ml-1.5 text-warn" title="On your star list">★</span>}</div>
                      <div className="truncate text-[12px] text-muted">{r.e.market.label} · Proj <b className="text-fg">{projTxt(r)}</b> · main {fmtLine(r.e.line)} · <Matchup e={r.e} size={12} /></div>
                    </div>
                    <span className="shrink-0 rounded-md bg-warn/15 px-2 py-0.5 text-[12px] font-semibold text-warn">{rungs.length} rungs</span>
                  </div>
                  <div className="mt-2.5 space-y-1">
                    {rungs.slice(0, 5).map((x) => (
                      <div key={x.line} className={cx("grid grid-cols-[72px_44px_1fr_auto] items-center gap-3 rounded-md px-2.5 py-1 text-[13px] tabular-nums", heat(x.edge))}>
                        <span className="font-semibold text-up">o{fmtLine(x.line)}</span>
                        <span className="text-[12px] text-muted">{(x.p * 100).toFixed(0)}%</span>
                        <span className="flex items-center gap-1.5 font-bold text-strong">{formatOdds(x.odds, fmt)}<BookBadge book={x.book} size="xs" /></span>
                        <span className="font-bold text-pos">{formatPct(x.edge)}</span>
                      </div>
                    ))}
                    {rungs.length > 5 && <div className="px-2.5 pt-0.5 text-[12px] text-dim">+{rungs.length - 5} more rungs ›</div>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {sel && ladView === "list" && <div className={cx("sticky top-0 hidden shrink-0 lg:block", showFair ? "w-[600px]" : "w-[560px]")}>{SidePanel()}</div>}
    </div>
  );

  const renderBody = (rows: MarketRow[], shown: MarketRow[]) => <PaneRows rows={rows} shown={shown} />;

  // ---------- Anytime TD allocation: every ATD Yes above the ATD floor, staked from the user's table ----------
  const slip = useApp((st) => st.slip);
  const pick = useApp((st) => st.pick);
  const atdView = "singles" as "singles" | "parlays"; // TD parlays live on the Parlays page
  const atdPool = useMemo(() => atdLegs(evals.filter((e) => e.market.key === "anytime_td" && !e.prop.alt)), [evals]);
  const [atdSort, setAtdSort] = useState<SortState>({ key: null, dir: -1 });
  const atdSp = sortControl(atdSort, setAtdSort, ["player", "cell"]);
  const AtdTable = () => {
    const rows = atdRows;
    const total = rows.reduce((n, r) => n + atdStake(r.best!.odds, r.edge!), 0);
    const ev = rows.reduce((n, r) => n + atdStake(r.best!.odds, r.edge!) * r.edge!, 0);
    const cells = new Map<string, { n: number; usd: number }>();
    for (const r of rows) {
      const k = atdCell(r.best!.odds, r.edge!).join("|");
      const c = cells.get(k) ?? { n: 0, usd: 0 };
      c.n++; c.usd += atdStake(r.best!.odds, r.edge!);
      cells.set(k, c);
    }
    const open = rows.filter((r) => !slip[r.e.player.id]);
    const usd = (x: number) => `$${x % 1 ? x.toFixed(2) : x}`;
    return (
      <div className="flex flex-col gap-4 pb-6">
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <h2 className="text-lg font-bold text-strong">Anytime TD Allocation</h2>
          <label className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[12px] text-muted" title="Only ATD Yes plays at or above this edge">
            <span>ATD floor</span>
            <input type="number" step={0.5} min={0} value={atdFloor * 100} onChange={(e) => setEdgePrefs({ atdThreshold: Math.max(0, +e.target.value || 0) })} className="w-10 bg-transparent font-semibold text-fg outline-none" />%
          </label>
          <span className={cx("ml-auto flex items-center gap-5 text-muted", atdView === "parlays" && "hidden")}>
            <span>Players <b className="text-strong">{rows.length}</b></span>
            <span>Total to allocate <b className="text-lg text-strong">{usd(total)}</b></span>
            <span>Exp. profit <b className="text-pos">+{usd(Math.round(ev * 100) / 100)}</b></span>
            <button disabled={!open.length} onClick={() => open.forEach((r) => { const o = toOpp(r); if (o) pick(toPick(o, settings)); })} className="rounded-md border border-pos/60 px-3 py-1.5 font-semibold text-pos hover:bg-pos/10 disabled:opacity-40" title="Adds every ATD play to the slip for players who don't already have a pick">
              Pick all {open.length ? `(${open.length})` : ""}
            </button>
          </span>
        </div>
        {atdView === "parlays" ? <ParlayBoard kind="atd" pool={atdPool} books={myBooks} fmt={fmt} /> : (<>

        <div className="overflow-hidden rounded-xl border border-line bg-panel">
          <div className="border-b border-line px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-dim">Your stake table · players and $ in each cell today</div>
          <table className="w-full text-center text-[13px]">
            <thead className="text-[12px] text-muted">
              <tr><th className="px-4 py-2 text-left font-semibold">Odds</th>{ATD_EDGE_BANDS.map((b) => <th key={b} className="px-4 py-2 font-semibold">Edge {b}</th>)}</tr>
            </thead>
            <tbody>
              {ATD_TABLE.map((row, i) => (
                <tr key={row.odds} className="border-t border-line">
                  <td className="px-4 py-2.5 text-left font-semibold text-strong">{row.odds}</td>
                  {row.stakes.map((st, j) => {
                    const c = cells.get(`${i}|${j}`);
                    return (
                      <td key={j} className={cx("px-4 py-2.5", c && "bg-pos/10")}>
                        <div className="font-bold tabular-nums text-strong">{st}</div>
                        <div className={cx("text-[11px]", c ? "text-pos" : "text-dim")}>{c ? `${c.n} player${c.n === 1 ? "" : "s"} · ${usd(c.usd)}` : "—"}</div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="overflow-hidden rounded-xl border border-line bg-panel">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line text-[12px] text-muted">
              <tr>
                <SortTh label="Player" {...atdSp("player")} align="left" className="px-4 py-2.5 text-left font-semibold" />
                <SortTh label="Hit %" {...atdSp("hit")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Fair" {...atdSp("fair")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Best Price" {...atdSp("price")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Edge" {...atdSp("edge")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Table Cell" {...atdSp("cell")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Stake" {...atdSp("stake")} className="px-3 py-2.5 text-center font-semibold" />
                <SortTh label="Pick" {...atdSp("pick")} className="w-[78px] px-2 py-2.5 text-center font-semibold" />
                <SortTh label="Bet" {...atdSp("bet")} className="w-[96px] px-2 py-2.5 text-center font-semibold" title="Sort by book" />
                <SortTh label="Placed" {...atdSp("placed")} className="w-[64px] px-2 py-2.5 text-center font-semibold" />
              </tr>
            </thead>
            <tbody>
              {!rows.length && <tr><td colSpan={10} className="px-4 py-10 text-center text-muted">No Anytime TD plays at or above your {formatPct(atdFloor)} ATD floor. Upload projections or lower the floor.</td></tr>}
              {sortRows(rows, {
                player: (r) => r.e.player.name, hit: (r) => r.e.fair?.pOver, fair: (r) => (r.e.fair ? 1 / r.e.fair.pOver : null), price: (r) => oddsKey(r.best?.odds),
                edge: (r) => r.edge, cell: (r) => { const [ri, ci] = atdCell(r.best!.odds, r.edge!); return ri * 100 + ci; }, stake: (r) => atdStake(r.best!.odds, r.edge!),
                pick: (r) => (slip[r.e.player.id]?.propId === r.e.prop.id ? 1 : 0), bet: (r) => r.best?.book,
                placed: (r) => (isPlaced(placedKey(r.e.prop.id, "over", r.e.line)) ? 1 : 0),
              }, atdSort).map((r) => {
                const o = toOpp(r);
                const [ri, ci] = atdCell(r.best!.odds, r.edge!);
                return (
                  <tr key={r.e.prop.id} className="border-t border-line hover:bg-panel-2/40">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="relative shrink-0">
                          <Headshot name={r.e.player.name} color={r.e.team.color} size={32} src={r.e.player.headshot} />
                          <span className="absolute -bottom-1 -right-1"><TeamLogo team={r.e.team} size={14} /></span>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-strong">{r.e.player.name} <span className="text-[11px] font-normal text-dim">{r.e.player.pos}</span></div>
                          <div className="text-[11px] text-muted"><Matchup e={r.e} size={12} /> · {fmtTime(r.e.game.start)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 text-center tabular-nums text-fg">{r.e.fair ? `${(r.e.fair.pOver * 100).toFixed(1)}%` : "—"}</td>
                    <td className="px-3 text-center tabular-nums text-muted">{r.fair != null ? formatOdds(r.fair, fmt) : "—"}</td>
                    <td className="px-3"><span className="mx-auto block w-fit min-w-[150px]"><Price odds={r.best!.odds} book={r.best!.book} /></span></td>
                    <td className={cx("px-3 text-center font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge!)}</td>
                    <td className="px-3 text-center text-[11px] text-muted">{ATD_TABLE[ri].odds}<br />Edge {ATD_EDGE_BANDS[ci]}</td>
                    <td className="px-3 text-center text-[15px] font-bold tabular-nums text-strong">{usd(atdStake(r.best!.odds, r.edge!))}</td>
                    <td className="px-2 text-center">{o && <PickButton o={o} compact />}</td>
                    <td className="px-2 text-center">{o && <BetLink p={toPick(o, settings)} />}</td>
                    <td className="px-2 text-center"><PlacedToggle k={placedKey(r.e.prop.id, "over", r.e.line)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>)}
      </div>
    );
  };

  // toolbar filters (rendered into the Grid toolbar), shown even when nothing matches
  const toolbarPortals = (<>
    {Portal(slots?.main, <>
      <label className={cx(pc, "border-pos/40")} title="Edge range for collapsed cards and Top Plays (blank max = no cap)">
        <span className="text-dim">Edge</span>
        <input type="number" step={0.5} min={0} value={floor * 100} onChange={(e) => setEdgePrefs({ threshold: Math.max(0, +e.target.value || 0) })} className="w-9 bg-transparent font-semibold text-fg outline-none" />
        <span className="text-dim">to</span>
        <input type="number" step={5} min={0} placeholder="Any" value={maxEdgePct ?? ""} onChange={(e) => setGrid({ pvMaxEdge: e.target.value === "" ? null : Math.max(0, +e.target.value) })} className="w-8 bg-transparent font-semibold text-fg outline-none placeholder:text-dim" /><span className="text-dim">%</span>
        {maxEdgePct != null && <button onClick={() => setGrid({ pvMaxEdge: null })} className="text-dim hover:text-fg" title="Clear max edge">✕</button>}
      </label>
      <details className="relative shrink-0">
        <summary className={cx(pc, "cursor-pointer list-none")}>
          <span className="text-dim">Books</span> <b className="text-fg">{myBooks.length}/{allMyBooks.length}</b> <span className="text-[10px] text-dim">▾</span>
        </summary>
        <div className="absolute left-0 z-50 mt-1 w-56 rounded-lg border border-line bg-panel p-2 shadow-xl">
          <div className="mb-1 flex justify-between px-1 text-[11px] text-dim">
            <button onClick={() => setHidden([])} className="hover:text-fg">Show all</button>
            <span>{sport} prices</span>
          </div>
          {allMyBooks.map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-panel-2/60">
              <input type="checkbox" checked={!hiddenBooks.includes(k)} onChange={(e) => setHidden(e.target.checked ? hiddenBooks.filter((x) => x !== k) : [...hiddenBooks, k])} />
              <BookBadge book={k} size="sm" className="text-fg" />
            </label>
          ))}
          <div className="mt-1 border-t border-line px-1 pt-1 text-[11px] text-dim">Books you can bet are set in Settings.</div>
        </div>
      </details>
    </>)}
    {Portal(slots?.more, <>
      <label className={pc} title="Only show prices inside this odds range (blank = no limit)">
        <span className="text-dim">Odds</span>
        <input type="number" step={25} placeholder="Any" value={minOdds ?? ""} onChange={(e) => setGrid({ pvMinOdds: e.target.value === "" ? null : +e.target.value })} className="w-12 bg-transparent font-semibold text-fg outline-none placeholder:text-dim" />
        <span className="text-dim">to</span>
        <input type="number" step={25} placeholder="Any" value={maxOdds ?? ""} onChange={(e) => setGrid({ pvMaxOdds: e.target.value === "" ? null : +e.target.value })} className="w-12 bg-transparent font-semibold text-fg outline-none placeholder:text-dim" />
        {(minOdds != null || maxOdds != null) && <button onClick={() => setGrid({ pvMinOdds: null, pvMaxOdds: null })} className="text-dim hover:text-fg" title="Clear odds range">✕</button>}
      </label>
      <label className={pc} title="Anytime TD Yes is the one market with its own edge floor; its stake comes from your ATD stake table">
        <span className="text-dim">ATD floor</span>
        <input type="number" step={0.5} min={0} value={atdFloor * 100} onChange={(e) => setEdgePrefs({ atdThreshold: Math.max(0, +e.target.value || 0) })} className="w-9 bg-transparent font-semibold text-fg outline-none" /><span className="text-dim">%</span>
      </label>
      <span className="mx-1 h-6 w-px bg-line" />
      <span className="text-[11px] font-bold uppercase tracking-wider text-dim">Alt Lines</span>
      <label className={pc} title="Only show alt lines with at least this edge">
        <span className="text-dim">Min edge</span>
        <input type="number" step={2.5} value={ap.threshold} onChange={(e) => setAltPrefs({ threshold: +e.target.value || 0 })} className="w-9 bg-transparent font-semibold text-fg outline-none" /><span className="text-dim">%</span>
      </label>
      <label className={pc} title="Hide long shots: alt lines must hit at least this often">
        <span className="text-dim">Min hit</span>
        <input type="number" step={5} value={ap.minProb} onChange={(e) => setAltPrefs({ minProb: +e.target.value || 0 })} className="w-8 bg-transparent font-semibold text-fg outline-none" /><span className="text-dim">%</span>
      </label>
      <label className={cx(pc, "cursor-pointer")} title="Only alts on the side of the line your projection is on">
        <input type="checkbox" checked={ap.requireAgree} onChange={(e) => setAltPrefs({ requireAgree: e.target.checked })} className="accent-green-500" />
        <span>Projection agrees</span>
      </label>
      <span className="text-[12px] text-dim">{altTotal} alt line{altTotal === 1 ? "" : "s"}</span>
    </>)}
  </>);

  const asideOff = useApp((st) => !!st.grid.pvAsideOff);
  /** Parlays page: legs from main lines, your plays at the edge floor, ladder rungs or Anytime TDs. */
  const parlaySrc = useApp((st) => st.grid.parlaySource ?? "main");
  const src = (parlaySrc === "atd" && sport === "NBA") || parlaySrc === "plays" ? "main" : parlaySrc; // Plays is now a switch on Main lines
  const playsPool = useMemo(() => collectPlays(evals, { myBooks, floor, alts: false, minOdds, maxOdds, maxEdge: maxEdgePct == null ? null : maxEdgePct / 100, atdFloor: sport === "NBA" ? null : atdFloor })
    .flatMap((pl): Leg[] => pl.books.map((b) => ({
      e: pl.e, book: b.book, odds: b.odds, p: pl.p, edge: b.edge,
      label: pl.e.market.binary ? `${pl.e.market.label} ${pl.side === "over" ? "Yes" : "No"}` : `${pl.side === "over" ? "o" : "u"}${fmtLine(pl.line)} ${pl.e.market.short}`,
    }))), [evals, myBooks, floor, minOdds, maxOdds, maxEdgePct, sport, atdFloor]);
  const SOURCES: [typeof src, string, string][] = [
    ["main", "Main Lines", "Every main line with a positive edge, either side, at each book's own line."],
    ["ladder", "Alt Lines", "Overs above the main line from the Ladders list."],
    ...(sport === "NBA" ? [] : [["atd", "Anytime TD", "Anytime TD Yes at each book."] as [typeof src, string, string]]),
  ];
  /** "Legs from" tabs: sit above the filter panel and span its full width. */
  const legsFrom = (
    <div className="flex flex-col gap-1.5 text-[13px]">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">Legs from</span>
      <div className={cx("grid h-9 items-center rounded-lg border border-line bg-panel p-0.5", SOURCES.length === 3 ? "grid-cols-3" : "grid-cols-2")} role="tablist" aria-label="Parlay legs from">
        {SOURCES.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={src === k} onClick={() => setGrid({ parlaySource: k })} className={cx("h-full whitespace-nowrap rounded-md px-1 font-semibold", src === k ? "bg-pos/15 text-pos" : "text-muted hover:text-fg")}>{l}</button>
        ))}
      </div>
    </div>
  );
  /** Build mode: main lines, alt lines and Anytime TDs in one list, so a parlay can mix them. */
  /** Every posted line (every rung, over and under) at every book you use; the builder filters by edge and hit. */
  const buildLegs = useMemo((): Leg[] => {
    const mainLine = new Map(players.flat().map((r) => [`${r.e.player.id}|${r.e.market.key}`, r.e.line]));
    const out: Leg[] = [];
    for (const [pm, rows] of ladderMap) {
      for (const row of rows) for (const br of row.all) for (const side of ["over", "under"] as Side[]) {
        const x = br[side];
        if (!x || !inRange(x.odds) || x.e.market.model.type === "multiDouble") continue;
        const m = x.e.market, atd = m.key === "anytime_td";
        if (atd && (side === "under" || sport === "NBA")) continue;
        const label = atd ? "Anytime TD" : m.binary ? `${m.label} ${side === "over" ? "Yes" : "No"}` : `${side === "over" ? "o" : "u"}${fmtLine(row.line)} ${m.short}`;
        const type = atd ? "atd" : m.binary || !x.e.prop.alt || row.line === mainLine.get(pm) ? "main" : "alt"; // a book's own main line counts as main
        out.push({ e: x.e, label, book: br.book, odds: x.odds, p: x.p, edge: x.edge, type, side, line: row.line });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ladderMap, players, sport, minOdds, maxOdds]);
  const ParlaysTab = () => (
    <div className="pb-6">
      {src === "atd" ? <ParlayBoard key="atd" kind="atd" top={legsFrom} pool={atdPool} buildFrom={buildLegs} buildStars={sport === "NFL" ? starIds : undefined} books={myBooks} fmt={fmt} />
        : src === "ladder" ? <ParlayBoard key="ladder" kind="ladder" top={legsFrom} pool={ladderPool} buildFrom={buildLegs} buildStars={sport === "NFL" ? starIds : undefined} books={myBooks} fmt={fmt} stars={starIds} />
        : <ParlayBoard key="main" kind="main" top={legsFrom} pool={mainPool} buildFrom={buildLegs} buildStars={sport === "NFL" ? starIds : undefined} playsPool={playsPool} playsHelp={`Only legs at your ${(floor * 100).toFixed(1).replace(/\.0$/, "")}%+ Plays edge${sport === "NBA" ? "" : ` (ATD ${(atdFloor * 100).toFixed(1).replace(/\.0$/, "")}%+)`}`} books={myBooks} fmt={fmt} stars={sport === "NFL" ? starIds : undefined} />}
    </div>
  );

  if (!players.length)
    return (
      <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">
        {mode === "player" && toolbarPortals}
        No props match.{" "}
        {(minOdds != null || maxOdds != null) && <button onClick={() => setGrid({ pvMinOdds: null, pvMaxOdds: null })} className="font-semibold text-pos underline">Clear the odds range</button>}
      </div>
    );

  return (
    <div className="flex h-[calc(100vh-268px)] min-h-[400px] gap-4">
    <div className="min-w-0 flex-1 overflow-auto pr-1">
    {mode === "ladders" ? LaddersTab() : mode === "td" ? (sport === "NBA" ? (
      <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">TD Allocation is for NFL and CFB. Switch sport to see Anytime TD plays.</div>
    ) : AtdTable()) : mode === "parlays" ? ParlaysTab() : (<>
    {toolbarPortals}
    <div className="flex items-start gap-4">
    <div className={cx("flex min-w-0 flex-1 flex-col gap-2", "max-w-[1040px]")}>
      <div className="mb-1 flex items-center justify-between text-[12px] text-muted">
        <span>{players.length} player{players.length === 1 ? "" : "s"}</span>
        <span className="flex gap-3">
          <button onClick={() => setExpandedCards(new Set(players.map((r) => r[0].e.player.id)))} className="hover:text-fg">Expand all</button>
          <button onClick={() => setExpandedCards(new Set())} className="hover:text-fg">Collapse all</button>
        </span>
      </div>
      {players.map((rows) => {
        const p = rows[0].e;
        const cardOpen = expandedCards.has(p.player.id);
        const expanded = open.has(p.player.id);
        const strong = rows.filter((r) => inEdge(r) || r.alts.length > 0);
        const positive = rows.filter((r) => (r.edge ?? 0) >= MIN_SHOW || r.alts.length > 0);
        const nMain = rows.filter(inEdge).length;
        const nAlts = rows.reduce((n, r) => n + r.alts.length, 0);
        const shown = !cardOpen ? strong : expanded ? rows : positive;
        const hidden = cardOpen ? rows.length - positive.length : 0;
        return (
          <section key={p.player.id} id={`pv-${p.player.id}`} className="w-full overflow-hidden rounded-xl border border-line bg-panel">
            <header onClick={() => toggleCard(p.player.id)} className="flex cursor-pointer select-none items-center gap-3 px-4 py-2.5 hover:bg-panel-2/60">
              <span className={cx("w-3 text-[11px] text-dim transition-transform", cardOpen && "rotate-90")}>▶</span>
              <span className="relative shrink-0">
                <Headshot name={p.player.name} color={p.team.color} size={38} src={p.player.headshot} />
                <span className="absolute -bottom-1 -right-1 rounded-full bg-panel p-px"><TeamLogo team={p.team} size={16} /></span>
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/player/${p.player.id}`} onClick={(ev) => ev.stopPropagation()} className="text-[16px] font-semibold text-strong hover:text-pos">{p.player.name}</Link>
                <div className="flex items-center gap-1.5 text-[12px] text-muted">{p.player.pos} · <Matchup e={p} /> · {fmtDay(p.game.start)} {fmtTime(p.game.start)}</div>
                {sport === "NFL" && <ModelChips name={p.player.name} team={p.team.abbr} pos={p.player.pos} opp={p.opp.abbr} className="mt-0.5" />}
              </div>
              <button onClick={(ev) => { ev.stopPropagation(); toggleStar(p.player.id); }} title={myStars.includes(p.player.id) ? "Remove from your stars" : starIds.has(p.player.id) ? (sport === "NFL" ? "On your NFL star list" : "Auto star (top 20% at position). Click to pin") : "Mark as a star"}
                className={cx("text-[16px] leading-none", myStars.includes(p.player.id) ? "text-warn" : starIds.has(p.player.id) ? "text-warn/50" : "text-dim hover:text-warn")}>{starIds.has(p.player.id) ? "★" : "☆"}</button>
              {placedPlayers.has(p.player.id) && <span className="rounded-md bg-up/15 px-2 py-0.5 text-[12px] font-semibold text-up" title="You've marked a bet on this player as placed">✓ Bet placed</span>}
              {nAlts > 0 && <span className="rounded-md bg-warn/15 px-2 py-0.5 text-[12px] font-semibold text-warn">{nAlts} alt{nAlts > 1 ? "s" : ""}</span>}
              <span className={cx("text-[12px]", nMain ? "font-semibold text-pos" : "text-dim")}>
                {nMain ? `${nMain} edge${nMain > 1 ? "s" : ""} ≥ ${(floor * 100).toFixed(1).replace(/\.0$/, "")}%` : `No ${(floor * 100).toFixed(1).replace(/\.0$/, "")}%+ main lines`}
              </span>
              <span className="text-[12px] text-dim">{cardOpen ? "Collapse" : `${rows.length} Markets`}</span>
            </header>
            {shown.length > 0 || cardOpen ? (shown.length ? renderBody(rows, shown) : <div className="border-t border-line/50 px-4 py-2 text-[13px] text-dim">No edges of 5% or more</div>) : null}
            {hidden > 0 && (
              <button onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(p.player.id)) n.delete(p.player.id); else n.add(p.player.id); return n; })} className="w-full border-t border-line/50 py-1.5 text-[12px] text-dim hover:text-fg">
                {expanded ? "Hide markets under 5%" : `+ ${hidden} more market${hidden > 1 ? "s" : ""} under 5% edge`}
              </button>
            )}
          </section>
        );
      })}
    </div>
    {sel && <div className={cx("sticky top-0 hidden shrink-0 lg:block", showFair ? "w-[600px] min-[2400px]:w-[660px]" : "w-[560px] min-[2400px]:w-[620px]")}>{SidePanel()}</div>}
    </div>
    </>)}
    </div>
    <aside className={cx("hidden w-[340px] shrink-0 flex-col gap-4 min-[1580px]:w-[400px]", mode === "player" && !asideOff ? "min-[1440px]:flex" : "")}>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <div className="flex rounded-lg border border-line bg-panel-2/60 p-0.5 text-[12px]">
            {([["top", `Top Plays ${topPlays.length}`], ["stars", `★ Stars ${starPlays.length}`]] as ["top" | "stars", string][]).map(([k, l]) => (
              <button key={k} onClick={() => setGrid({ pvAsideTab: k })} className={cx("h-7 rounded-md px-2.5 font-semibold uppercase tracking-wide", asideTab === k ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg")}>{l}</button>
            ))}
          </div>
          {asideTab === "top" ? (
            <span className="text-[12px] text-muted">{(floor * 100).toFixed(1).replace(/\.0$/, "")}%+</span>
          ) : (
            <label className="flex items-center gap-1 text-[12px] text-muted" title="Main-line edges for star players, from this % up to your edge floor">
              <input type="number" step={1} min={0} value={starMin} onChange={(e) => setGrid({ pvStarMin: Math.max(0, +e.target.value || 0) })} className="w-8 rounded border border-line bg-transparent px-1 text-right font-semibold text-fg outline-none" />
              –{(floor * 100).toFixed(1).replace(/\.0$/, "")}%
            </label>
          )}
        </div>
        {asideTab === "stars" && <div className="border-b border-line px-4 py-1.5 text-[11px] text-dim">{sport === "NFL" ? "Your NFL star list" : "Top 20% at each position by projection"}, plus players you ★ on their card.</div>}
        {(() => {
          const list = asideTab === "top" ? topPlays : starPlays;
          if (!list.length) return <div className="px-4 py-6 text-center text-[13px] text-muted">{asideTab === "top" ? "No plays at the edge floor." : `No star plays between ${starMin}% and the floor.`}</div>;
          return (
            <ol className="min-h-0 flex-1 divide-y divide-line overflow-auto">
              {list.map((r, i) => {
                const o = toOpp(r);
                return (
                  <li key={r.e.prop.id} className="flex items-center gap-2 px-3 py-2.5 min-[1580px]:gap-3 min-[1580px]:px-4">
                    <span className="w-4 text-right text-[12px] tabular-nums text-dim">{i + 1}</span>
                    <button onClick={() => jumpTo(r.e.player.id)} className="min-w-0 flex-1 text-left">
                      <div className="flex items-center gap-1.5"><TeamLogo team={r.e.team} size={18} /><span className="truncate text-[14px] font-semibold text-fg hover:underline">{r.e.player.name}</span></div>
                      <div className="truncate text-[12px] text-muted">
                        <span className={r.over ? "text-up" : "text-down"}>{r.lean}</span> {r.e.market.label}
                      </div>
                    </button>
                    <div className="text-right">
                      <div className={cx("text-[13px] font-bold tabular-nums", asideTab === "top" ? "text-up" : "text-fg")}>{formatPct(r.edge)}</div>
                      {r.best && <div className="flex items-center justify-end gap-1 text-[12px] tabular-nums text-fg">{formatOdds(r.best.odds, fmt)} <BookBadge book={r.best.book} size="sm" iconOnly /></div>}
                    </div>
                    {o && <PickButton o={o} compact />}
                    {o && <PlacedToggle k={placedKey(r.e.prop.id, o.side, o.line)} />}
                  </li>
                );
              })}
            </ol>
          );
        })()}
      </div>
      {slipCount > 0
        ? <div className="max-h-[40%] shrink-0 overflow-auto min-[2230px]:hidden"><Slip /></div>
        : <div className="shrink-0 rounded-xl border border-line bg-panel px-4 py-3 text-[13px] text-muted min-[2230px]:hidden"><b className="text-fg">Bet slip</b> · empty. Pick a play to add it.</div>}
    </aside>
    <aside className="hidden w-[340px] shrink-0 overflow-auto min-[2230px]:block"><Slip /></aside>
    </div>
  );
}