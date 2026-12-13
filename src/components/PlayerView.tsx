"use client";
import { Fragment, useMemo, useState } from "react";
import { useApp } from "@/store/app";
import Link from "next/link";
import { marketStats } from "@/lib/markets";
import { formatOdds, formatPct, kellyFraction, probToAmerican, type OddsFormat } from "@/lib/odds";
import { oppLabel, type EdgeOpp } from "@/lib/edges";
import { FloatingSlip, PickButton, Slip, isPicked, toPick } from "./edges/common";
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

const ALT_VIEWS = [["rows", "Rows"], ["column", "Column"], ["strip", "Strip"], ["off", "Off"]] as const;

/** One block per player with every market listed underneath, best edge first; overlapping plays flagged. */
export default function PlayerView({ evals, fmt }: { evals: EvalProp[]; fmt: OddsFormat }) {
  const floor = useApp((st) => st.edgePrefs.threshold) / 100; // edge floor, e.g. 22.5%
  const minOdds = useApp((st) => st.grid.pvMinOdds ?? null);
  const maxOdds = useApp((st) => st.grid.pvMaxOdds ?? null);
  const setGrid = useApp((st) => st.setGrid);
  const inRange = (o: number) => (minOdds == null || o >= minOdds) && (maxOdds == null || o <= maxOdds);
  const altView = useApp((st) => st.grid.pvAlts ?? "rows");
  const ap = useApp((st) => st.altPrefs);
  const setAltPrefs = useApp((st) => st.setAltPrefs);
  const myBooks = useApp((st) => st.settings.myBooks);
  const { slip, pick, unpick, settings } = useApp();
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
    <div className="mb-2 flex max-w-[1000px] flex-wrap items-center gap-2 text-[12px] text-muted">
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
    <div className="flex flex-col gap-2">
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
          <section key={p.player.id} id={`pv-${p.player.id}`} className="w-full max-w-[1000px] overflow-hidden rounded-xl border border-line bg-panel">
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
            {shown.length > 0 || cardOpen ? (
            <table className="w-full table-fixed text-[14px]">
              <colgroup><col /><col className="w-14" /><col className="w-28" /><col className="w-24" /><col className="w-[188px]" />{altView === "column" && <col className="w-[290px]" />}<col className="w-[96px]" /></colgroup>
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-dim">
                  <th className="px-4 py-1.5 font-semibold">Market</th>
                  <th className="px-2 text-right font-semibold">Proj</th>
                  <th className="px-2 font-semibold">Bet</th>
                  <th className="px-2 text-right font-semibold">Edge</th>
                  <th className="px-4 font-semibold">Price</th>
                  {altView === "column" && <th className="border-l border-line/60 px-3 font-semibold text-warn">Best Alt</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => {
                  const coveredBy = i > 0 && (r.edge ?? 0) > 0 ? rows.slice(0, rows.indexOf(r)).find((x) => (x.edge ?? 0) > 0 && overlaps(x, r)) : undefined;
                  const proj = r.e.projection;
                  const star = rows.indexOf(r) === 0 && (r.edge ?? 0) > 0;
                  const ak = `${r.e.player.id}|${r.e.market.key}`;
                  const aOpen = altOpen.has(ak);
                  const ba = bestAlt(r);
                  const toggleAlt = () => setAltOpen((st) => { const n = new Set(st); if (n.has(ak)) n.delete(ak); else n.add(ak); return n; });
                  const mainWeak = (r.edge ?? 0) < MIN_SHOW;
                  return (
                    <Fragment key={r.e.prop.id}>
                    <tr className={cx("border-t border-line/50", mainWeak && r.alts.length > 0 && "opacity-60")} title={r.fair != null ? `Fair ${formatOdds(r.fair, fmt)}` : undefined}>
                      <td className="truncate px-4 py-2">
                        <span className={cx("font-medium", coveredBy ? "text-muted" : "text-strong")}>{star && <span className="mr-1.5 text-yellow-400">★</span>}{r.e.market.label}</span>
                        {coveredBy && <span className="ml-2 text-[11px] text-dim" title={`Same lean as ${coveredBy.lean} ${coveredBy.e.market.label}, which has the bigger edge`}>≈ {coveredBy.e.market.label}</span>}
                        {altView === "rows" && r.alts.length > 0 && (
                          <button onClick={toggleAlt} className="ml-2 rounded-md bg-warn/15 px-1.5 py-0.5 text-[11px] font-semibold text-warn hover:bg-warn/25">
                            {aOpen ? "▾" : "▸"} {r.alts.length} alt{r.alts.length > 1 ? "s" : ""} · up to {formatPct(ba!.edge)}
                          </button>
                        )}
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
                      {altView === "column" && (
                        <td className="border-l border-line/60 px-3">
                          {ba ? (
                            <span className="flex items-center gap-2 whitespace-nowrap">
                              <span className={cx("font-semibold", ba.side === "over" ? "text-pos" : "text-neg")}>{altLabel(ba, true)}</span>
                              <span className="font-bold tabular-nums text-strong">{formatOdds(ba.odds, fmt)}</span>
                              <BookBadge book={ba.book} size="sm" iconOnly />
                              <span className={cx("font-bold tabular-nums", altEdgeCls(ba.edge))}>{formatPct(ba.edge)}</span>
                              <PickButton o={altOpp(ba)} compact />
                              {r.alts.length > 1 && <button onClick={toggleAlt} className="text-[11px] font-semibold text-warn hover:underline">{aOpen ? "less" : `+${r.alts.length - 1}`}</button>}
                            </span>
                          ) : <span className="text-dim">—</span>}
                        </td>
                      )}
                      <td className="pr-3 text-right">{(() => { const o = toOpp(r); return o && (r.edge ?? 0) > 0 ? <PickButton o={o} compact /> : null; })()}</td>
                    </tr>
                    {/* Rows / Column: one sub-row per alt line */}
                    {((altView === "rows" && aOpen) || (altView === "column" && aOpen)) && r.alts.filter((x) => altView === "rows" || x !== ba).map((x) => (
                      <tr key={`${x.side}${x.line}`} className="bg-warn/[0.04] text-[13px]">
                        <td className="truncate py-1.5 pl-9 pr-2 text-muted">↳ Alt · {x.books} book{x.books > 1 ? "s" : ""} · hits {(x.p * 100).toFixed(0)}%</td>
                        <td className="px-2 text-right text-[12px] tabular-nums text-dim" title="Fair odds">{formatOdds(probToAmerican(x.p), fmt)}</td>
                        <td className="px-2"><span className={cx("whitespace-nowrap font-semibold", x.side === "over" ? "text-pos" : "text-neg")}>{x === ba && <span className="mr-1 text-yellow-400">★</span>}{altLabel(x)}</span></td>
                        <td className="px-2 text-right"><span className={cx("font-bold tabular-nums", altEdgeCls(x.edge))}>{formatPct(x.edge)}</span></td>
                        <td className="px-4">
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <span className="w-12 text-right font-bold tabular-nums text-strong">{formatOdds(x.odds, fmt)}</span>
                            <BookBadge book={x.book} size="sm" className="text-[12px] text-fg" />
                          </span>
                        </td>
                        {altView === "column" && <td className="border-l border-line/60" />}
                        <td className="pr-3 text-right"><PickButton o={altOpp(x)} compact /></td>
                      </tr>
                    ))}
                    {/* Strip: every alt as a chip under the market */}
                    {altView === "strip" && r.alts.length > 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 pb-2 pt-0.5">
                          <div className="flex flex-wrap gap-1.5 pl-5">
                            {r.alts.map((x) => {
                              const o = altOpp(x);
                              const on = isPicked(slip, o);
                              return (
                                <button key={`${x.side}${x.line}`} onClick={() => (on ? unpick(x.e.player.id) : pick(toPick(o, settings)))}
                                  title={`${altLabel(x)} ${formatOdds(x.odds, fmt)} at ${x.book} · fair ${formatOdds(probToAmerican(x.p), fmt)} · hits ${(x.p * 100).toFixed(0)}% · ${on ? "click to remove" : "click to pick"}`}
                                  className={cx("flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] whitespace-nowrap",
                                    on ? "border-pos bg-pos/20" : x.edge >= 0.5 ? "border-pos/50 bg-pos/15" : x.edge >= 0.35 ? "border-pos/30 bg-pos/10" : "border-line bg-panel-2/60 hover:border-pos/40")}>
                                  {x === ba && <span className="text-yellow-400">★</span>}
                                  <span className={cx("font-semibold", x.side === "over" ? "text-pos" : "text-neg")}>{altLabel(x, true)}</span>
                                  <span className="font-bold tabular-nums text-strong">{formatOdds(x.odds, fmt)}</span>
                                  <BookBadge book={x.book} size="sm" iconOnly />
                                  <span className={cx("font-bold tabular-nums", altEdgeCls(x.edge))}>{formatPct(x.edge)}</span>
                                  {on && <span className="text-pos">✓</span>}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
                {!shown.length && cardOpen && <tr><td colSpan={6} className="px-4 py-2 text-[13px] text-dim">No edges of 5% or more</td></tr>}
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