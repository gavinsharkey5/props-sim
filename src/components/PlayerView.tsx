"use client";
import { Fragment, useMemo, useState } from "react";
import { useApp } from "@/store/app";
import Link from "next/link";
import { marketStats } from "@/lib/markets";
import { formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import { FloatingSlip, PickButton, Slip } from "./edges/common";
import type { EvalProp, Side } from "@/lib/evaluate";
import { BookBadge, Headshot, cx, fmtDay, fmtLine, fmtTime } from "./ui";

interface MarketRow {
  e: EvalProp;
  over: boolean;
  lean: string;
  edge: number | null;
  fair: number | null;
  best?: { book: string; odds: number };
  bookCount: number;
  alts: AltStep[]; // alt lines (both sides) clearing the alt floor
}

interface AltStep { e: EvalProp; side: Side; line: number; book: string; odds: number; edge: number; p: number; books: number }

const ALT_VIEWS = [["nested", "1 · Nested"], ["split", "2 · Split"], ["ladder", "3 · Ladder"], ["tiles", "4 · Tiles"], ["pane", "5 · Side Panel"], ["off", "Off"]] as const;
const ALT_KEYS: string[] = ALT_VIEWS.map((v) => v[0]);

/** One block per player with every market listed underneath, best edge first; overlapping plays flagged. */
export default function PlayerView({ evals, fmt }: { evals: EvalProp[]; fmt: OddsFormat }) {
  const floor = useApp((st) => st.edgePrefs.threshold) / 100; // edge floor, e.g. 22.5%
  const minOdds = useApp((st) => st.grid.pvMinOdds ?? null);
  const maxOdds = useApp((st) => st.grid.pvMaxOdds ?? null);
  const setGrid = useApp((st) => st.setGrid);
  const inRange = (o: number) => (minOdds == null || o >= minOdds) && (maxOdds == null || o <= maxOdds);
  const altViewRaw = useApp((st) => st.grid.pvAlts);
  const altView = altViewRaw && ALT_KEYS.includes(altViewRaw) ? altViewRaw : "nested";
  const ap = useApp((st) => st.altPrefs);
  const setAltPrefs = useApp((st) => st.setAltPrefs);
  const myBooks = useApp((st) => st.settings.myBooks);
  const [altOpen, setAltOpen] = useState<Set<string>>(new Set()); // markets with their alt rows expanded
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
          if (b.line === mainLine.get(pm) || !myBooks.includes(b.book)) continue;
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
      const bks = e.books
        .filter((b) => b.line === e.line && (over ? b.over : b.under) != null)
        .map((b) => ({ book: b.book, odds: (over ? b.over : b.under)!, edge: (over ? b.edgeOver : b.edgeUnder) ?? null }))
        .filter((b) => inRange(b.odds))
        .sort((a, b) => b.odds - a.odds);
      if (!bks.length && (minOdds != null || maxOdds != null) && !altsBy.get(`${e.player.id}|${e.market.key}`)?.length) continue; // nothing inside the odds range
      const row: MarketRow = {
        e, over,
        lean: e.market.binary ? (over ? "Yes" : "No") : `${over ? "Over" : "Under"} ${fmtLine(e.line)}`,
        edge: bks[0]?.edge ?? null,
        fair: e.fair ? (over ? e.fair.over : e.fair.under) : null,
        best: bks[0] ? { book: bks[0].book, odds: bks[0].odds } : undefined,
        bookCount: bks.length,
        alts: altView === "off" ? [] : altsBy.get(`${e.player.id}|${e.market.key}`) ?? [],
      };
      const list = by.get(e.player.id) ?? [];
      list.push(row);
      by.set(e.player.id, list);
    }
    return [...by.values()]
      .map((rows) => rows.sort((a, b) => (b.edge ?? -9) - (a.edge ?? -9)))
      .sort((a, b) => (b[0].edge ?? -9) - (a[0].edge ?? -9));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evals, minOdds, maxOdds, altsBy, altView]);

  const kellyMult = useApp((st) => st.settings.kellyFraction);
  const toOpp = (r: MarketRow): EdgeOpp | null => {
    if (!r.best || r.edge == null || !r.e.fair) return null;
    const side = r.over ? "over" : "under";
    const p = r.over ? r.e.fair.pOver : r.e.fair.pUnder;
    return {
      key: `${r.e.prop.id}|${side}`, e: r.e, side, line: r.e.line, book: r.best.book, odds: r.best.odds, edge: r.edge, p,
      kelly: kellyFraction(r.best.odds, p) * kellyMult, altCount: 0, label: oppLabel(r.e, side, r.e.line), bookCount: r.bookCount,
    };
  };
  const altOpp = (a: AltStep): EdgeOpp => ({
    key: `${a.e.prop.id}|${a.side}|${a.line}`, e: a.e, side: a.side, line: a.line, book: a.book, odds: a.odds, edge: a.edge, p: a.p,
    kelly: kellyFraction(a.odds, a.p) * kellyMult, altCount: 0, label: oppLabel(a.e, a.side, a.line), bookCount: a.books,
  });
  const altLabel = (a: AltStep, short = false) => (a.e.market.binary ? (a.side === "over" ? "Yes" : "No") : `${short ? (a.side === "over" ? "o" : "u") : a.side === "over" ? "Over " : "Under "}${fmtLine(a.line)}`);
  const bestAlt = (r: MarketRow) => r.alts.reduce<AltStep | null>((m, a) => (!m || a.edge > m.edge ? a : m), null);
  const altEdgeCls = (x: number) => (x >= 0.5 ? "text-up" : x >= 0.25 ? "text-pos" : "text-fg");
  const altTotal = players.reduce((n, rows) => n + rows.reduce((m, r) => m + r.alts.length, 0), 0);
  const topPlays = useMemo(
    () => players.flatMap((rows) => rows.filter((r) => (r.edge ?? 0) >= floor)).sort((a, b) => (b.edge ?? 0) - (a.edge ?? 0)),
    [players, floor],
  );
  const jumpTo = (id: string) => {
    setExpandedCards((s) => new Set(s).add(id));
    requestAnimationFrame(() => document.getElementById(`pv-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const overlaps = (a: MarketRow, b: MarketRow) =>
    a.over === b.over && a.e.market.key !== b.e.market.key && marketStats(a.e.market).some((s) => marketStats(b.e.market).includes(s));
  const MIN_SHOW = 0.05; // markets below this edge are folded away
  const edgeCls = (x: number | null) => (x == null ? "text-dim" : x >= 0.2 ? "text-up" : x > 0 ? "text-fg" : "text-down");

  // ---------- alt-line layouts ----------
  const heat = (x: number) => (x >= 0.5 ? "bg-pos/25" : x >= 0.35 ? "bg-pos/15" : x >= 0.2 ? "bg-pos/[0.08]" : "");
  const sideCls = (over: boolean) => (over ? "text-pos" : "text-neg");
  const toggleKey = (k: string) => setAltOpen((st) => { const n = new Set(st); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const projTxt = (r: MarketRow) => (r.e.projection == null ? "—" : r.e.market.binary ? `${(r.e.projection * 100).toFixed(0)}%` : r.e.projection.toFixed(1));
  const covered = (r: MarketRow, rows: MarketRow[]) => {
    const i = rows.indexOf(r);
    return i > 0 && (r.edge ?? 0) > 0 ? rows.slice(0, i).find((x) => (x.edge ?? 0) > 0 && overlaps(x, r)) : undefined;
  };
  const MarketName = ({ r, rows }: { r: MarketRow; rows: MarketRow[] }) => {
    const cb = covered(r, rows);
    const star = rows.indexOf(r) === 0 && (r.edge ?? 0) > 0;
    return (
      <span className="truncate">
        <span className={cx("font-medium", cb ? "text-muted" : "text-strong")}>{star && <span className="mr-1.5 text-yellow-400">★</span>}{r.e.market.label}</span>
        {cb && <span className="ml-2 text-[11px] text-dim" title={`Same lean as ${cb.lean} ${cb.e.market.label}, which has the bigger edge`}>≈ {cb.e.market.label}</span>}
      </span>
    );
  };
  const Price = ({ odds, book, big }: { odds: number; book: string; big?: boolean }) => (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span className={cx("w-12 text-right font-bold tabular-nums text-strong", big ? "text-[15px]" : "text-[13px]")}>{formatOdds(odds, fmt)}</span>
      <BookBadge book={book} size="sm" className={cx("text-fg", big ? "text-[13px]" : "text-[12px]")} />
    </span>
  );
  const MainPick = ({ r }: { r: MarketRow }) => { const o = toOpp(r); return o && (r.edge ?? 0) > 0 ? <PickButton o={o} compact /> : null; };
  const AltChip = ({ r }: { r: MarketRow }) => {
    const ba = bestAlt(r);
    if (!ba) return <span className="text-[12px] text-dim">—</span>;
    return <span className="whitespace-nowrap text-[12px] font-semibold text-warn">{r.alts.length} alt{r.alts.length > 1 ? "s" : ""} · up to {formatPct(ba.edge)}</span>;
  };

  /** Every line posted for one player + market, best over and under at your books. */
  const ladderFor = (playerId: string, marketKey: string) => {
    const by = new Map<number, { line: number; over?: AltStep; under?: AltStep }>();
    for (const e of evals) {
      if (e.player.id !== playerId || e.market.key !== marketKey) continue;
      for (const b of e.books) {
        if (!myBooks.includes(b.book) || (b.liquidity != null && b.liquidity < 10)) continue;
        const row = by.get(b.line) ?? { line: b.line };
        for (const side of ["over", "under"] as Side[]) {
          const odds = side === "over" ? b.over : b.under, edge = side === "over" ? b.edgeOver : b.edgeUnder, p = side === "over" ? b.pOver : b.pUnder;
          if (odds == null || edge == null || p == null) continue;
          const cur = row[side];
          if (!cur) row[side] = { e, side, line: b.line, book: b.book, odds, edge, p, books: 1 };
          else { cur.books++; if (odds > cur.odds) Object.assign(cur, { e, book: b.book, odds, edge, p }); }
        }
        by.set(b.line, row);
      }
    }
    return [...by.values()].sort((a, b) => a.line - b.line);
  };
  const [sel, setSel] = useState<string | null>(null); // Side Panel: selected player|market

  const head = (cols: string[], right: number[] = []) => (
    <thead>
      <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-dim">
        {cols.map((c, i) => <th key={i} className={cx("py-1.5 font-semibold", i === 0 ? "px-4" : "px-2", right.includes(i) && "text-right")}>{c}</th>)}
      </tr>
    </thead>
  );

  /** 1 · Nested: click a market to fold its alt lines open underneath, in their own small table. */
  const Nested = ({ rows, shown }: { rows: MarketRow[]; shown: MarketRow[] }) => (
    <table className="w-full table-fixed text-[14px]">
      <colgroup><col className="w-8" /><col /><col className="w-16" /><col className="w-28" /><col className="w-24" /><col className="w-[200px]" /><col className="w-[180px]" /><col className="w-[84px]" /></colgroup>
      {head(["", "Market", "Proj", "Bet", "Edge", "Price", "Alt Lines", ""], [2, 4])}
      <tbody>
        {shown.map((r) => {
          const k = `${r.e.player.id}|${r.e.market.key}`;
          const isOpen = altOpen.has(k) && r.alts.length > 0;
          return (
            <Fragment key={r.e.prop.id}>
              <tr onClick={() => r.alts.length && toggleKey(k)} className={cx("border-t border-line/50", r.alts.length > 0 && "cursor-pointer hover:bg-panel-2/50", isOpen && "bg-panel-2/40")}>
                <td className="pl-4 text-[11px] text-warn">{r.alts.length > 0 && (isOpen ? "▾" : "▸")}</td>
                <td className="py-2 pr-2"><MarketName r={r} rows={rows} /></td>
                <td className="px-2 text-right tabular-nums text-fg">{projTxt(r)}</td>
                <td className="px-2"><span className={cx("whitespace-nowrap font-semibold", sideCls(r.over))}>{r.lean}</span></td>
                <td className="px-2 text-right"><span className={cx("font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</span></td>
                <td className="px-2">{r.best ? <Price odds={r.best.odds} book={r.best.book} big /> : <span className="text-dim">—</span>}</td>
                <td className="px-2"><AltChip r={r} /></td>
                <td className="pr-3 text-right" onClick={(ev) => ev.stopPropagation()}><MainPick r={r} /></td>
              </tr>
              {isOpen && (
                <tr className="bg-panel-2/40">
                  <td />
                  <td colSpan={7} className="pb-3 pr-4">
                    <div className="overflow-hidden rounded-lg border border-warn/30 bg-panel">
                      <div className="grid grid-cols-[1fr_70px_70px_100px_200px_80px] items-center gap-2 border-b border-line px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-dim">
                        <span>Alt Line</span><span className="text-right">Hit</span><span className="text-right">Fair</span><span className="text-right">Edge</span><span>Price</span><span />
                      </div>
                      {r.alts.map((a) => (
                        <div key={`${a.side}${a.line}`} className={cx("grid grid-cols-[1fr_70px_70px_100px_200px_80px] items-center gap-2 border-t border-line/40 px-3 py-1.5 text-[13px] first:border-t-0", heat(a.edge))}>
                          <span className={cx("font-semibold", sideCls(a.side === "over"))}>{a === bestAlt(r) && <span className="mr-1 text-yellow-400">★</span>}{altLabel(a)}</span>
                          <span className="text-right tabular-nums text-fg">{(a.p * 100).toFixed(0)}%</span>
                          <span className="text-right tabular-nums text-muted">{formatOdds(probToAmerican(a.p), fmt)}</span>
                          <span className={cx("text-right font-bold tabular-nums", altEdgeCls(a.edge))}>{formatPct(a.edge)}</span>
                          <Price odds={a.odds} book={a.book} />
                          <span className="text-right"><PickButton o={altOpp(a)} compact /></span>
                        </div>
                      ))}
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );

  /** 2 · Split: main line on the left half, its alt lines listed on the right half. */
  const Split = ({ rows, shown }: { rows: MarketRow[]; shown: MarketRow[] }) => (
    <div className="text-[14px]">
      <div className="grid grid-cols-2 border-b border-line/50 text-[11px] font-semibold uppercase tracking-wider text-dim">
        <div className="grid grid-cols-[1fr_56px_100px_84px_170px_70px] gap-2 px-4 py-1.5"><span>Market</span><span className="text-right">Proj</span><span>Bet</span><span className="text-right">Edge</span><span>Price</span><span /></div>
        <div className="grid grid-cols-[100px_60px_84px_1fr_70px] gap-2 border-l border-line/60 px-4 py-1.5 text-warn"><span>Alt Line</span><span className="text-right">Hit</span><span className="text-right">Edge</span><span>Price</span><span /></div>
      </div>
      {shown.map((r) => (
        <div key={r.e.prop.id} className="grid grid-cols-2 border-t border-line/50 first:border-t-0">
          <div className="grid grid-cols-[1fr_56px_100px_84px_170px_70px] items-center gap-2 px-4 py-2">
            <MarketName r={r} rows={rows} />
            <span className="text-right tabular-nums text-fg">{projTxt(r)}</span>
            <span className={cx("whitespace-nowrap font-semibold", sideCls(r.over))}>{r.lean}</span>
            <span className={cx("text-right font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</span>
            {r.best ? <Price odds={r.best.odds} book={r.best.book} big /> : <span className="text-dim">—</span>}
            <span className="text-right"><MainPick r={r} /></span>
          </div>
          <div className="border-l border-line/60 px-4 py-1">
            {r.alts.length === 0 ? <div className="py-1 text-[12px] text-dim">No alt lines at {ap.threshold}%+</div> : r.alts.map((a) => (
              <div key={`${a.side}${a.line}`} className={cx("grid grid-cols-[100px_60px_84px_1fr_70px] items-center gap-2 rounded px-1 py-1 text-[13px]", heat(a.edge))}>
                <span className={cx("font-semibold", sideCls(a.side === "over"))}>{a === bestAlt(r) && <span className="mr-1 text-yellow-400">★</span>}{altLabel(a)}</span>
                <span className="text-right tabular-nums text-fg">{(a.p * 100).toFixed(0)}%</span>
                <span className={cx("text-right font-bold tabular-nums", altEdgeCls(a.edge))}>{formatPct(a.edge)}</span>
                <Price odds={a.odds} book={a.book} />
                <span className="text-right"><PickButton o={altOpp(a)} compact /></span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  /** 3 · Ladder: each market's lines laid out left to right (low to high), main line outlined. */
  const LadderView = ({ rows, shown }: { rows: MarketRow[]; shown: MarketRow[] }) => (
    <div className="text-[14px]">
      {shown.map((r) => {
        const k = `${r.e.player.id}|${r.e.market.key}`;
        const isOpen = !altOpen.has(k) && r.alts.length > 0; // ladders start open
        const steps = [...r.alts, ...(r.best && r.edge != null && r.e.fair ? [{ e: r.e, side: (r.over ? "over" : "under") as Side, line: r.e.line, book: r.best.book, odds: r.best.odds, edge: r.edge, p: r.over ? r.e.fair.pOver : r.e.fair.pUnder, books: r.bookCount, main: true }] : [])]
          .sort((a, b) => (a.side === b.side ? a.line - b.line : a.side === "over" ? -1 : 1)) as (AltStep & { main?: boolean })[];
        return (
          <div key={r.e.prop.id} className="border-t border-line/50 first:border-t-0">
            <div onClick={() => r.alts.length && toggleKey(k)} className={cx("grid grid-cols-[20px_1fr_60px_110px_90px_200px_160px_76px] items-center gap-2 px-4 py-2", r.alts.length > 0 && "cursor-pointer hover:bg-panel-2/50")}>
              <span className="text-[11px] text-warn">{r.alts.length > 0 && (isOpen ? "▾" : "▸")}</span>
              <MarketName r={r} rows={rows} />
              <span className="text-right tabular-nums text-fg">{projTxt(r)}</span>
              <span className={cx("whitespace-nowrap font-semibold", sideCls(r.over))}>{r.lean}</span>
              <span className={cx("text-right font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</span>
              {r.best ? <Price odds={r.best.odds} book={r.best.book} big /> : <span className="text-dim">—</span>}
              <AltChip r={r} />
              <span className="text-right" onClick={(ev) => ev.stopPropagation()}><MainPick r={r} /></span>
            </div>
            {isOpen && (
              <div className="overflow-x-auto px-4 pb-3 pl-10">
                <table className="border-separate border-spacing-x-1 text-[13px]">
                  <tbody>
                    <tr>
                      <th className="pr-2 text-left text-[11px] font-semibold uppercase tracking-wider text-dim">Line</th>
                      {steps.map((s) => <th key={`${s.side}${s.line}`} className={cx("min-w-[92px] rounded-t-md px-2 pt-1.5 text-center font-semibold", sideCls(s.side === "over"), s.main && "border-x border-t border-fg/40")}>{s.main && <div className="text-[10px] uppercase tracking-wider text-dim">Main</div>}{altLabel(s)}</th>)}
                    </tr>
                    <tr>
                      <th className="pr-2 text-left text-[11px] font-semibold uppercase tracking-wider text-dim">Price</th>
                      {steps.map((s) => <td key={`${s.side}${s.line}`} className={cx("px-2 py-1 text-center", s.main && "border-x border-fg/40")}><span className="inline-flex items-center gap-1 font-bold tabular-nums text-strong">{formatOdds(s.odds, fmt)}<BookBadge book={s.book} size="sm" iconOnly /></span></td>)}
                    </tr>
                    <tr>
                      <th className="pr-2 text-left text-[11px] font-semibold uppercase tracking-wider text-dim">Hit</th>
                      {steps.map((s) => <td key={`${s.side}${s.line}`} className={cx("px-2 py-0.5 text-center tabular-nums text-fg", s.main && "border-x border-fg/40")}>{(s.p * 100).toFixed(0)}%</td>)}
                    </tr>
                    <tr>
                      <th className="pr-2 text-left text-[11px] font-semibold uppercase tracking-wider text-dim">Edge</th>
                      {steps.map((s) => <td key={`${s.side}${s.line}`} className={cx("rounded-md px-2 py-1 text-center font-bold tabular-nums", heat(s.edge), altEdgeCls(s.edge), s.main && "rounded-none border-x border-fg/40")}>{formatPct(s.edge)}</td>)}
                    </tr>
                    <tr>
                      <th />
                      {steps.map((s) => <td key={`${s.side}${s.line}`} className={cx("px-2 pb-1.5 pt-1 text-center", s.main && "rounded-b-md border-x border-b border-fg/40")}>{s.main ? <MainPick r={r} /> : <PickButton o={altOpp(s)} compact />}</td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  /** 4 · Tiles: one tile per market across the card's width; the alt lines sit inside each tile. */
  const Tiles = ({ rows, shown }: { rows: MarketRow[]; shown: MarketRow[] }) => (
    <div className="grid grid-cols-1 gap-2 p-3 lg:grid-cols-2 2xl:grid-cols-3">
      {shown.map((r) => {
        const cb = covered(r, rows);
        return (
          <div key={r.e.prop.id} className={cx("flex flex-col rounded-lg border bg-panel-2/40", rows.indexOf(r) === 0 && (r.edge ?? 0) > 0 ? "border-pos/40" : "border-line", cb && "opacity-70")}>
            <div className="flex items-center justify-between px-3 pt-2.5 text-[12px] text-muted">
              <MarketName r={r} rows={rows} />
              <span className="whitespace-nowrap">Proj <b className="text-fg">{projTxt(r)}</b></span>
            </div>
            <div className="flex items-center gap-3 px-3 pb-2.5 pt-1.5">
              <div className="min-w-0 flex-1">
                <div className={cx("text-[17px] font-bold", sideCls(r.over))}>{r.lean}</div>
                {r.best ? <div className="mt-0.5 flex items-center gap-1.5 text-[13px]"><b className="tabular-nums text-strong">{formatOdds(r.best.odds, fmt)}</b><BookBadge book={r.best.book} size="sm" className="text-[12px] text-fg" /></div> : <div className="text-[12px] text-dim">No price</div>}
              </div>
              <div className={cx("text-[20px] font-black tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</div>
              <MainPick r={r} />
            </div>
            {r.alts.length > 0 && (
              <div className="border-t border-warn/30 px-3 py-1.5">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-warn">Alt lines</div>
                {r.alts.map((a) => (
                  <div key={`${a.side}${a.line}`} className={cx("flex items-center gap-2 rounded px-1 py-1 text-[13px]", heat(a.edge))}>
                    <span className={cx("w-[72px] font-semibold", sideCls(a.side === "over"))}>{a === bestAlt(r) && <span className="mr-0.5 text-yellow-400">★</span>}{altLabel(a, true)}</span>
                    <b className="w-12 text-right tabular-nums text-strong">{formatOdds(a.odds, fmt)}</b>
                    <BookBadge book={a.book} size="sm" iconOnly />
                    <span className="flex-1 text-[11px] text-dim">hits {(a.p * 100).toFixed(0)}%</span>
                    <span className={cx("font-bold tabular-nums", altEdgeCls(a.edge))}>{formatPct(a.edge)}</span>
                    <PickButton o={altOpp(a)} compact />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  /** 5 · Side Panel: click a market; its full ladder (every line, over and under) opens in the open space. */
  const PaneRows = ({ rows, shown }: { rows: MarketRow[]; shown: MarketRow[] }) => (
    <table className="w-full table-fixed text-[14px]">
      <colgroup><col /><col className="w-14" /><col className="w-28" /><col className="w-24" /><col className="w-[190px]" /><col className="w-[90px]" /><col className="w-[84px]" /></colgroup>
      {head(["Market", "Proj", "Bet", "Edge", "Price", "Alts", ""], [1, 3])}
      <tbody>
        {shown.map((r) => {
          const k = `${r.e.player.id}|${r.e.market.key}`;
          return (
            <tr key={r.e.prop.id} onClick={() => setSel(k)} className={cx("cursor-pointer border-t border-line/50 hover:bg-panel-2/50", sel === k && "bg-warn/10 outline outline-1 outline-warn/40")}>
              <td className="py-2 pl-4 pr-2"><MarketName r={r} rows={rows} /></td>
              <td className="px-2 text-right tabular-nums text-fg">{projTxt(r)}</td>
              <td className="px-2"><span className={cx("whitespace-nowrap font-semibold", sideCls(r.over))}>{r.lean}</span></td>
              <td className="px-2 text-right"><span className={cx("font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</span></td>
              <td className="px-2">{r.best ? <Price odds={r.best.odds} book={r.best.book} big /> : <span className="text-dim">—</span>}</td>
              <td className="px-2 text-[12px] font-semibold text-warn">{r.alts.length ? `${r.alts.length} ›` : <span className="text-dim">›</span>}</td>
              <td className="pr-3 text-right" onClick={(ev) => ev.stopPropagation()}><MainPick r={r} /></td>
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
    const lad = ladderFor(r.e.player.id, r.e.market.key);
    const Cell = ({ s }: { s?: AltStep }) => s ? (
      <div className={cx("flex items-center justify-between gap-2 rounded-md px-2 py-1", heat(s.edge))}>
        <span className="flex items-center gap-1 font-bold tabular-nums text-strong">{formatOdds(s.odds, fmt)}<BookBadge book={s.book} size="sm" iconOnly /></span>
        <span className={cx("font-bold tabular-nums", s.edge >= ap.threshold / 100 ? altEdgeCls(s.edge) : s.edge > 0 ? "text-muted" : "text-down")}>{formatPct(s.edge)}</span>
        {s.edge >= ap.threshold / 100 && s.p * 100 >= ap.minProb ? <PickButton o={altOpp(s)} compact /> : <span className="w-[52px]" />}
      </div>
    ) : <div className="px-2 text-dim">—</div>;
    return (
      <div className="overflow-hidden rounded-xl border border-warn/30 bg-panel">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Headshot name={r.e.player.name} color={r.e.team.color} size={34} src={r.e.player.headshot} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold text-strong">{r.e.player.name} · {r.e.market.label}</div>
            <div className="text-[12px] text-muted">Proj <b className="text-fg">{projTxt(r)}</b> · main line {fmtLine(r.e.line)} · {r.e.team.abbr} {r.e.game.homeId === r.e.team.id ? "vs" : "@"} {r.e.opp.abbr}</div>
          </div>
          <button onClick={() => setSel(null)} className="text-dim hover:text-fg">✕</button>
        </div>
        <div className="grid grid-cols-[64px_44px_1fr_1fr] gap-x-2 border-b border-line px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-dim">
          <span>Line</span><span className="text-right">Hit O</span><span className="text-pos">Over · Price · Edge</span><span className="text-neg">Under · Price · Edge</span>
        </div>
        <div className="max-h-[60vh] overflow-auto">
          {lad.map((l) => (
            <div key={l.line} className={cx("grid grid-cols-[64px_44px_1fr_1fr] items-center gap-x-2 border-t border-line/40 px-3 py-1 text-[13px]", l.line === r.e.line && "bg-panel-2/70")}>
              <span className="font-semibold text-fg">{fmtLine(l.line)}{l.line === r.e.line && <span className="ml-1 text-[10px] uppercase text-dim">main</span>}</span>
              <span className="text-right tabular-nums text-muted">{l.over ? `${(l.over.p * 100).toFixed(0)}%` : "—"}</span>
              <Cell s={l.over} />
              <Cell s={l.under} />
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderBody = (rows: MarketRow[], shown: MarketRow[]) =>
    altView === "split" ? <Split rows={rows} shown={shown} />
    : altView === "ladder" ? <LadderView rows={rows} shown={shown} />
    : altView === "tiles" ? <Tiles rows={rows} shown={shown} />
    : altView === "pane" ? <PaneRows rows={rows} shown={shown} />
    : <Nested rows={rows} shown={shown} />;

  if (!players.length)
    return (
      <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">
        No props match.{" "}
        {(minOdds != null || maxOdds != null) && <button onClick={() => setGrid({ pvMinOdds: null, pvMaxOdds: null })} className="font-semibold text-pos underline">Clear the odds range</button>}
      </div>
    );

  return (
    <div className="flex h-[calc(100vh-190px)] min-h-[400px] gap-4">
    <div className="min-w-0 flex-1 overflow-auto pr-1">
    <div className="mb-2 flex items-center gap-3 text-[12px] text-muted">
      <span>Collapsed cards show edges of {(floor * 100).toFixed(1).replace(/\.0$/, "")}%+ only.</span>
      <button onClick={() => setExpandedCards(new Set(players.map((r) => r[0].e.player.id)))} className="rounded-md border border-line px-2 py-1 hover:text-fg">Expand All</button>
      <button onClick={() => setExpandedCards(new Set())} className="rounded-md border border-line px-2 py-1 hover:text-fg">Collapse All</button>
      <label className="ml-auto flex items-center gap-1.5 rounded-md border border-line px-2 py-1" title="Only show prices inside this odds range (blank = no limit)">
        <span>Odds</span>
        <input type="number" step={25} placeholder="Any" value={minOdds ?? ""} onChange={(e) => setGrid({ pvMinOdds: e.target.value === "" ? null : +e.target.value })} className="w-14 bg-transparent font-semibold text-fg outline-none placeholder:text-dim" />
        <span className="text-dim">to</span>
        <input type="number" step={25} placeholder="Any" value={maxOdds ?? ""} onChange={(e) => setGrid({ pvMaxOdds: e.target.value === "" ? null : +e.target.value })} className="w-14 bg-transparent font-semibold text-fg outline-none placeholder:text-dim" />
        {(minOdds != null || maxOdds != null) && <button onClick={() => setGrid({ pvMinOdds: null, pvMaxOdds: null })} className="ml-1 text-dim hover:text-fg" title="Clear odds range">✕</button>}
      </label>
    </div>
    <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
      <span className="font-semibold uppercase tracking-wide text-dim">Alt Lines</span>
      <div className="flex overflow-hidden rounded-md border border-line">
        {ALT_VIEWS.map(([k, label]) => (
          <button key={k} onClick={() => setGrid({ pvAlts: k })} className={cx("px-2.5 py-1 font-semibold", altView === k ? "bg-warn/20 text-warn" : "hover:text-fg")}>{label}</button>
        ))}
      </div>
      {altView !== "off" && (
        <>
          <label className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1" title="Only show alt lines with at least this edge">
            <span>Min Edge</span>
            <input type="number" step={2.5} value={ap.threshold} onChange={(e) => setAltPrefs({ threshold: +e.target.value || 0 })} className="w-12 bg-transparent font-semibold text-fg outline-none" />%
          </label>
          <label className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1" title="Hide long shots: alt lines must hit at least this often">
            <span>Min Hit</span>
            <input type="number" step={5} value={ap.minProb} onChange={(e) => setAltPrefs({ minProb: +e.target.value || 0 })} className="w-10 bg-transparent font-semibold text-fg outline-none" />%
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2 py-1" title="Only alts on the side of the line your projection is on">
            <input type="checkbox" checked={ap.requireAgree} onChange={(e) => setAltPrefs({ requireAgree: e.target.checked })} />
            <span>Projection agrees</span>
          </label>
          <span className="text-dim">{altTotal} alt line{altTotal === 1 ? "" : "s"} · odds {minOdds ?? ap.minOdds} to {maxOdds != null ? maxOdds : `+${ap.maxOdds}`}</span>
        </>
      )}
    </div>
    <div className="flex items-start gap-4">
    <div className={cx("flex min-w-0 flex-1 flex-col gap-2", altView === "pane" && "max-w-[860px]")}>
      {players.map((rows) => {
        const p = rows[0].e;
        const cardOpen = expandedCards.has(p.player.id);
        const expanded = open.has(p.player.id);
        const strong = rows.filter((r) => (r.edge ?? 0) >= floor || r.alts.length > 0);
        const positive = rows.filter((r) => (r.edge ?? 0) >= MIN_SHOW || r.alts.length > 0);
        const nMain = rows.filter((r) => (r.edge ?? 0) >= floor).length;
        const nAlts = rows.reduce((n, r) => n + r.alts.length, 0);
        const shown = !cardOpen ? strong : expanded ? rows : positive;
        const hidden = cardOpen ? rows.length - positive.length : 0;
        return (
          <section key={p.player.id} id={`pv-${p.player.id}`} className="w-full overflow-hidden rounded-xl border border-line bg-panel">
            <header onClick={() => toggleCard(p.player.id)} className="flex cursor-pointer select-none items-center gap-3 px-4 py-2.5 hover:bg-panel-2/60">
              <span className={cx("w-3 text-[11px] text-dim transition-transform", cardOpen && "rotate-90")}>▶</span>
              <Headshot name={p.player.name} color={p.team.color} size={36} src={p.player.headshot} />
              <div className="min-w-0 flex-1">
                <Link href={`/player/${p.player.id}`} onClick={(ev) => ev.stopPropagation()} className="text-[16px] font-semibold text-strong hover:text-pos">{p.player.name}</Link>
                <div className="text-[12px] text-muted">{p.player.pos} · {p.team.abbr} {p.game.homeId === p.team.id ? "vs" : "@"} {p.opp.abbr} · {fmtDay(p.game.start)} {fmtTime(p.game.start)}</div>
              </div>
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
    {altView === "pane" && <div className="sticky top-0 hidden w-[480px] shrink-0 lg:block"><SidePanel /></div>}
    </div>
    </div>
    <aside className="hidden w-[360px] shrink-0 flex-col gap-3 overflow-auto xl:flex">
      <div className="rounded-xl border border-line bg-panel">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="text-[13px] font-bold uppercase tracking-wide text-fg">Top Plays</h2>
          <span className="text-[12px] text-muted">{topPlays.length} at {(floor * 100).toFixed(1).replace(/\.0$/, "")}%+</span>
        </div>
        {topPlays.length === 0 ? (
          <div className="px-4 py-6 text-center text-[13px] text-muted">No plays at the edge floor.</div>
        ) : (
          <ol className="max-h-[44vh] divide-y divide-line overflow-auto">
            {topPlays.map((r, i) => {
              const o = toOpp(r);
              return (
                <li key={r.e.prop.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="w-4 text-right text-[12px] tabular-nums text-dim">{i + 1}</span>
                  <button onClick={() => jumpTo(r.e.player.id)} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-[13px] font-semibold text-fg hover:underline">{r.e.player.name}</div>
                    <div className="truncate text-[12px] text-muted">
                      <span className={r.over ? "text-up" : "text-down"}>{r.lean}</span> {r.e.market.label}
                    </div>
                  </button>
                  <div className="text-right">
                    <div className="text-[13px] font-bold tabular-nums text-up">{formatPct(r.edge)}</div>
                    {r.best && <div className="flex items-center justify-end gap-1 text-[12px] tabular-nums text-fg">{formatOdds(r.best.odds, fmt)} <BookBadge book={r.best.book} size="xs" /></div>}
                  </div>
                  {o && <PickButton o={o} compact />}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <Slip />
    </aside>
    <div className="xl:hidden"><FloatingSlip /></div>
    </div>
  );
}