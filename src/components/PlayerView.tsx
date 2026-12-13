"use client";
import { Fragment, useMemo, useState } from "react";
import { useApp } from "@/store/app";
import Link from "next/link";
import { formatOdds, formatPct, kellyFraction, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import { FloatingSlip, PickButton, Slip } from "./edges/common";
import type { EvalProp, Side } from "@/lib/evaluate";
import { isAtdYes } from "@/lib/atd";
import { resolveSet } from "@/lib/projections";
import { nflSimulatorHref } from "@/lib/nflSim/link";
import { simulatorHref } from "@/lib/nbaSim/link";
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


/** One block per player with every market listed underneath, best edge first; overlapping plays flagged. */
export default function PlayerView({ evals, fmt }: { evals: EvalProp[]; fmt: OddsFormat }) {
  const floor = useApp((st) => st.edgePrefs.threshold) / 100; // edge floor, e.g. 22.5%
  const atdFloor = useApp((st) => st.edgePrefs.atdThreshold ?? 1) / 100; // Anytime TD "Yes" has its own floor
  const floorOf = (r: { e: EvalProp; over: boolean }) => (isAtdYes(r.e.market.key, r.over ? "over" : "under") ? atdFloor : floor);
  const maxEdgePct = useApp((st) => st.grid.pvMaxEdge ?? null);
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
  const myBooks = useApp((st) => st.settings.myBooks);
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
  }, [evals, minOdds, maxOdds, altsBy]);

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
  const altEdgeCls = (x: number) => (x >= 0.5 ? "text-up" : x >= 0.25 ? "text-pos" : "text-fg");
  const altTotal = players.reduce((n, rows) => n + rows.reduce((m, r) => m + r.alts.length, 0), 0);
  const topPlays = useMemo(
    () => players.flatMap((rows) => rows.filter(inEdge)).sort((a, b) => (b.edge ?? 0) - (a.edge ?? 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [players, floor, atdFloor, maxEdgePct],
  );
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
      <span className="truncate font-medium text-strong">{star && <span className="mr-1.5 text-yellow-400">★</span>}{r.e.market.label}</span>
    );
  };
  const Price = ({ odds, book, big, center }: { odds: number; book: string; big?: boolean; center?: boolean }) => (
    <span className={cx("flex items-center gap-2 whitespace-nowrap", center && "justify-center")}>
      <span className={cx(center ? "" : "w-12 text-right", " font-bold tabular-nums text-strong", big ? "text-[15px]" : "text-[13px]")}>{formatOdds(odds, fmt)}</span>
      <BookBadge book={book} size="sm" className={cx("text-fg", big ? "text-[13px]" : "text-[12px]")} />
    </span>
  );
  const MainPick = ({ r }: { r: MarketRow }) => { const o = toOpp(r); return o && (r.edge ?? 0) > 0 ? <PickButton o={o} compact /> : null; };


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
      <tr className="text-center text-[11px] font-semibold uppercase tracking-wider text-dim">
        {cols.map((c, i) => <th key={i} className={cx("px-2 py-1.5 font-semibold", right.includes(i) && "text-right")}>{c}</th>)}
      </tr>
    </thead>
  );

  /** Side Panel: click a market; its full ladder (every line, over and under) opens in the open space. */
  const PaneRows = ({ rows, shown }: { rows: MarketRow[]; shown: MarketRow[] }) => (
    <table className="w-full table-fixed text-[14px]">
      <colgroup><col /><col className="w-12" /><col className="w-24" /><col className="w-20" /><col className="w-[160px]" /><col className="w-[140px]" /><col className="w-[72px]" /></colgroup>
      {head(["Market", "Proj", "Bet", "Edge", "Price", `Alts ${ap.threshold}%+`, ""])}
      <tbody>
        {shown.map((r) => {
          const k = `${r.e.player.id}|${r.e.market.key}`;
          return (
            <tr key={r.e.prop.id} onClick={() => setSel(k)} className={cx("cursor-pointer border-t border-line/50 hover:bg-panel-2/50", sel === k && "bg-warn/10 outline outline-1 outline-warn/40")}>
              <td className="px-2 py-2 text-center"><MarketName r={r} rows={rows} /></td>
              <td className="px-2 text-center tabular-nums text-fg">{projTxt(r)}</td>
              <td className="px-2 text-center"><span className={cx("whitespace-nowrap font-semibold", sideCls(r.over))}>{r.lean}</span></td>
              <td className="px-2 text-center"><span className={cx("font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</span></td>
              <td className="px-2 text-center">{r.best ? <Price odds={r.best.odds} book={r.best.book} big center /> : <span className="text-dim">—</span>}</td>
              <td className="px-2 text-center text-[12px]">
                {r.alts.length ? (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-warn/50 bg-warn/15 px-2 py-0.5 font-semibold text-warn" title={`${r.alts.length} alt line${r.alts.length > 1 ? "s" : ""} at ${ap.threshold}%+ edge: click to see them`}>
                    {r.alts.length} alt{r.alts.length > 1 ? "s" : ""} · <b className="tabular-nums">{formatPct(Math.max(...r.alts.map((a) => a.edge)))}</b> ›
                  </span>
                ) : <span className="text-dim">—</span>}
              </td>
              <td className="px-2 text-center" onClick={(ev) => ev.stopPropagation()}><MainPick r={r} /></td>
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
    const lad = ladderFor(r.e.player.id, r.e.market.key).filter((l) => l.line >= r.e.line); // main line and up
    const Cell = ({ s }: { s?: AltStep }) => s ? (
      <div className={cx("flex items-center justify-between gap-1 rounded-md px-1.5 py-1", heat(s.edge))}>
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
          {(() => {
            const best = (side: Side) => lad.find((l) => l.line === r.e.line)?.[side]?.odds;
            const args = { name: r.e.player.name, pos: r.e.player.pos, values: projections[r.e.player.id]?.values, market: r.e.market.key, line: r.e.line, over: best("over"), under: best("under") };
            const href = sport === "NBA" ? simulatorHref(args) : nflSimulatorHref(args);
            return href ? <Link href={href} className="rounded-md border border-line px-2 py-1 text-[12px] font-semibold text-pos hover:border-pos">Simulate ↗</Link> : null;
          })()}
          <button onClick={() => setSel(null)} className="text-dim hover:text-fg">✕</button>
        </div>
        <div className="grid grid-cols-[62px_36px_1fr_1fr] gap-x-2 border-b border-line px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-dim">
          <span>Line</span><span className="text-right">Hit O</span><span className="text-pos">Over · Price · Edge</span><span className="text-neg">Under · Price · Edge</span>
        </div>
        <div className="max-h-[calc(100vh-330px)] min-h-[200px] overflow-y-auto overscroll-contain">
          {lad.map((l) => (
            <div key={l.line} className={cx("grid grid-cols-[62px_36px_1fr_1fr] items-center gap-x-2 border-t border-line/40 px-3 py-1 text-[13px]", l.line === r.e.line && "bg-panel-2/70")}>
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

  const renderBody = (rows: MarketRow[], shown: MarketRow[]) => <PaneRows rows={rows} shown={shown} />;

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
      <label className="flex items-center gap-1.5 rounded-md border border-pos/40 px-2 py-1" title="Edge range for collapsed cards and Top Plays (blank max = no cap)">
        <span>Edge</span>
        <input type="number" step={0.5} min={0} value={floor * 100} onChange={(e) => setEdgePrefs({ threshold: Math.max(0, +e.target.value || 0) })} className="w-12 bg-transparent font-semibold text-fg outline-none" />
        <span className="text-dim">to</span>
        <input type="number" step={5} min={0} placeholder="Any" value={maxEdgePct ?? ""} onChange={(e) => setGrid({ pvMaxEdge: e.target.value === "" ? null : Math.max(0, +e.target.value) })} className="w-12 bg-transparent font-semibold text-fg outline-none placeholder:text-dim" />%
        {maxEdgePct != null && <button onClick={() => setGrid({ pvMaxEdge: null })} className="ml-1 text-dim hover:text-fg" title="Clear max edge">✕</button>}
      </label>
      <label className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1" title="Anytime TD Yes is the one market with its own edge floor; its stake comes from your ATD stake table">
        <span>Anytime TD floor</span>
        <input type="number" step={0.5} min={0} value={atdFloor * 100} onChange={(e) => setEdgePrefs({ atdThreshold: Math.max(0, +e.target.value || 0) })} className="w-10 bg-transparent font-semibold text-fg outline-none" />%
      </label>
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
      {(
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
    <div className={cx("flex min-w-0 flex-1 flex-col gap-2", "max-w-[860px]")}>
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
    {<div className="sticky top-0 hidden w-[460px] shrink-0 lg:block min-[1920px]:w-[560px]">{SidePanel()}</div>}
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