"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/store/app";
import Link from "next/link";
import { marketStats } from "@/lib/markets";
import { formatOdds, formatPct, kellyFraction, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import { FloatingSlip, PickButton, Slip } from "./edges/common";
import type { EvalProp } from "@/lib/evaluate";
import { BookBadge, Headshot, cx, fmtDay, fmtLine, fmtTime } from "./ui";

interface MarketRow {
  e: EvalProp;
  over: boolean;
  lean: string;
  edge: number | null;
  fair: number | null;
  best?: { book: string; odds: number };
  bookCount: number;
}

/** One block per player with every market listed underneath, best edge first; overlapping plays flagged. */
export default function PlayerView({ evals, fmt }: { evals: EvalProp[]; fmt: OddsFormat }) {
  const floor = useApp((st) => st.edgePrefs.threshold) / 100; // edge floor, e.g. 22.5%
  const minOdds = useApp((st) => st.grid.pvMinOdds ?? null);
  const maxOdds = useApp((st) => st.grid.pvMaxOdds ?? null);
  const setGrid = useApp((st) => st.setGrid);
  const inRange = (o: number) => (minOdds == null || o >= minOdds) && (maxOdds == null || o <= maxOdds);
  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set()); // collapsed by default
  const [open, setOpen] = useState<Set<string>>(new Set()); // "show markets under 5%" within an expanded card
  const toggleCard = (id: string) => setExpandedCards((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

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
      if (!bks.length && (minOdds != null || maxOdds != null)) continue; // no price inside the odds range
      const row: MarketRow = {
        e, over,
        lean: e.market.binary ? (over ? "Yes" : "No") : `${over ? "Over" : "Under"} ${fmtLine(e.line)}`,
        edge: bks[0]?.edge ?? null,
        fair: e.fair ? (over ? e.fair.over : e.fair.under) : null,
        best: bks[0] ? { book: bks[0].book, odds: bks[0].odds } : undefined,
        bookCount: bks.length,
      };
      const list = by.get(e.player.id) ?? [];
      list.push(row);
      by.set(e.player.id, list);
    }
    return [...by.values()]
      .map((rows) => rows.sort((a, b) => (b.edge ?? -9) - (a.edge ?? -9)))
      .sort((a, b) => (b[0].edge ?? -9) - (a[0].edge ?? -9));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evals, minOdds, maxOdds]);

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
    <div className="mb-2 flex max-w-[1000px] items-center gap-3 text-[12px] text-muted">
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
    <div className="flex flex-col gap-2">
      {players.map((rows) => {
        const p = rows[0].e;
        const cardOpen = expandedCards.has(p.player.id);
        const expanded = open.has(p.player.id);
        const strong = rows.filter((r) => (r.edge ?? 0) >= floor);
        const positive = rows.filter((r) => (r.edge ?? 0) >= MIN_SHOW);
        const shown = !cardOpen ? strong : expanded ? rows : positive;
        const hidden = cardOpen ? rows.length - positive.length : 0;
        return (
          <section key={p.player.id} id={`pv-${p.player.id}`} className="w-full max-w-[1000px] overflow-hidden rounded-xl border border-line bg-panel">
            <header onClick={() => toggleCard(p.player.id)} className="flex cursor-pointer select-none items-center gap-3 px-4 py-2.5 hover:bg-panel-2/60">
              <span className={cx("w-3 text-[11px] text-dim transition-transform", cardOpen && "rotate-90")}>▶</span>
              <Headshot name={p.player.name} color={p.team.color} size={36} src={p.player.headshot} />
              <div className="min-w-0 flex-1">
                <Link href={`/player/${p.player.id}`} onClick={(ev) => ev.stopPropagation()} className="text-[16px] font-semibold text-strong hover:text-pos">{p.player.name}</Link>
                <div className="text-[12px] text-muted">{p.player.pos} · {p.team.abbr} {p.game.homeId === p.team.id ? "vs" : "@"} {p.opp.abbr} · {fmtDay(p.game.start)} {fmtTime(p.game.start)}</div>
              </div>
              <span className={cx("text-[12px]", strong.length ? "font-semibold text-pos" : "text-dim")}>
                {strong.length ? `${strong.length} edge${strong.length > 1 ? "s" : ""} ≥ ${(floor * 100).toFixed(1).replace(/\.0$/, "")}%` : `No ${(floor * 100).toFixed(1).replace(/\.0$/, "")}%+ edges`}
              </span>
              <span className="text-[12px] text-dim">{cardOpen ? "Collapse" : `${rows.length} Markets`}</span>
            </header>
            {shown.length > 0 || cardOpen ? (
            <table className="w-full table-fixed text-[14px]">
              <colgroup><col /><col className="w-14" /><col className="w-28" /><col className="w-24" /><col className="w-[188px]" /><col className="w-[96px]" /></colgroup>
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-dim">
                  <th className="px-4 py-1.5 font-semibold">Market</th>
                  <th className="px-2 text-right font-semibold">Proj</th>
                  <th className="px-2 font-semibold">Bet</th>
                  <th className="px-2 text-right font-semibold">Edge</th>
                  <th className="px-4 font-semibold">Price</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => {
                  const coveredBy = i > 0 && (r.edge ?? 0) > 0 ? rows.slice(0, rows.indexOf(r)).find((x) => (x.edge ?? 0) > 0 && overlaps(x, r)) : undefined;
                  const proj = r.e.projection;
                  const star = rows.indexOf(r) === 0 && (r.edge ?? 0) > 0;
                  return (
                    <tr key={r.e.prop.id} className="border-t border-line/50" title={r.fair != null ? `Fair ${formatOdds(r.fair, fmt)}` : undefined}>
                      <td className="truncate px-4 py-2">
                        <span className={cx("font-medium", coveredBy ? "text-muted" : "text-strong")}>{star && <span className="mr-1.5 text-yellow-400">★</span>}{r.e.market.label}</span>
                        {coveredBy && <span className="ml-2 text-[11px] text-dim" title={`Same lean as ${coveredBy.lean} ${coveredBy.e.market.label}, which has the bigger edge`}>≈ {coveredBy.e.market.label}</span>}
                      </td>
                      <td className="px-2 text-right tabular-nums text-fg">{proj == null ? "—" : r.e.market.binary ? `${(proj * 100).toFixed(0)}%` : proj.toFixed(1)}</td>
                      <td className="px-2"><span className={cx("whitespace-nowrap font-semibold", r.over ? "text-pos" : "text-neg")}>{r.lean}</span></td>
                      <td className="px-2 text-right"><span className={cx("font-bold tabular-nums", edgeCls(r.edge))}>{formatPct(r.edge)}</span></td>
                      <td className="px-4">
                        {r.best ? (
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <span className="w-12 text-right text-[15px] font-bold tabular-nums text-strong">{formatOdds(r.best.odds, fmt)}</span>
                            <BookBadge book={r.best.book} size="sm" className="text-[13px] text-fg" />
                          </span>
                        ) : <span className="text-dim">—</span>}
                      </td>
                      <td className="pr-3 text-right">{(() => { const o = toOpp(r); return o && (r.edge ?? 0) > 0 ? <PickButton o={o} compact /> : null; })()}</td>
                    </tr>
                  );
                })}
                {!shown.length && cardOpen && <tr><td colSpan={5} className="px-4 py-2 text-[13px] text-dim">No edges of 5% or more</td></tr>}
              </tbody>
            </table>
            ) : null}
            {hidden > 0 && (
              <button onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(p.player.id)) n.delete(p.player.id); else n.add(p.player.id); return n; })} className="w-full border-t border-line/50 py-1.5 text-[12px] text-dim hover:text-fg">
                {expanded ? "Hide markets under 5%" : `+ ${hidden} more market${hidden > 1 ? "s" : ""} under 5% edge`}
              </button>
            )}
          </section>
        );
      })}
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