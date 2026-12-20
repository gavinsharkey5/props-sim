"use client";
import { SortTh, oddsKey, useSort, type SortVal } from "@/components/sortable";
import { useEffect, useMemo, useState } from "react";
import { clv, kindOf, summarizePaper, ALT_MAX_ODDS, PAPER_FLOOR, type PaperBet, type PaperSummary } from "@/lib/paper/types";
import { BookBadge, cx } from "@/components/ui";
import { useApp } from "@/store/app";

const am = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const pct = (x: number | null, d = 1) => (x == null ? "—" : `${x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%`);
const money = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}$${Math.abs(x).toFixed(2)}`;
const tone = (x: number | null) => (x == null || x === 0 ? "" : x > 0 ? "text-pos" : "text-neg");
const BUCKETS: [string, number, number][] = [["25–30%", 0.25, 0.3], ["30–40%", 0.3, 0.4], ["40–60%", 0.4, 0.6], ["60%+", 0.6, Infinity]];

function Stat({ label, value, cls, sub }: { label: string; value: string; cls?: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={cx("mt-1 text-xl font-bold tabular-nums", cls)}>{value}</div>
      {sub && <div className="text-xs text-dim">{sub}</div>}
    </div>
  );
}

const SPLIT_COLS: [string, string, (x: [string, PaperSummary]) => SortVal][] = [
  ["k", "", (x) => x[0]], ["bets", "Bets", (x) => x[1].bets], ["rec", "Record", (x) => x[1].won - x[1].lost], ["staked", "Staked", (x) => x[1].staked],
  ["profit", "Profit", (x) => x[1].profit], ["roi", "ROI", (x) => x[1].roi], ["edge", "Avg edge", (x) => x[1].avgEdge], ["clv", "Avg CLV", (x) => x[1].avgClv],
];
function SplitTable({ rows: raw }: { rows: [string, PaperSummary][] }) {
  const { sorted: rows, props } = useSort(raw, Object.fromEntries(SPLIT_COLS.map(([k, , g]) => [k, g])), ["k"]);
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-panel-2 text-xs text-muted">
          <tr>{SPLIT_COLS.map(([k, h], i) => <SortTh key={k} label={h || "Split"} {...props(k)} align={i ? "center" : "left"} className={cx("px-3 py-2 font-medium", i ? "text-center" : "pl-4 text-left")} />)}</tr>
        </thead>
        <tbody>
          {rows.map(([k, s]) => (
            <tr key={k} className="border-t border-line">
              <td className="px-4 py-2.5 font-medium">{k}</td>
              <td className="px-3 py-2.5 text-center tabular-nums">{s.bets}</td>
              <td className="px-3 py-2.5 text-center tabular-nums">{s.won}–{s.lost}{s.voided ? <span className="text-dim"> ({s.voided} void)</span> : null}</td>
              <td className="px-3 py-2.5 text-center tabular-nums">${s.staked.toFixed(0)}</td>
              <td className={cx("px-3 py-2.5 text-center font-semibold tabular-nums", tone(s.profit))}>{money(s.profit)}</td>
              <td className={cx("px-3 py-2.5 text-center font-semibold tabular-nums", tone(s.roi))}>{pct(s.roi)}</td>
              <td className="px-3 py-2.5 text-center tabular-nums">{pct(s.avgEdge)}</td>
              <td className={cx("px-3 py-2.5 text-center tabular-nums", tone(s.avgClv))}>{pct(s.avgClv)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PaperPage() {
  const [bets, setBets] = useState<PaperBet[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [filter, setFilter] = useState<"all" | "open" | "settled">("all");
  const [kind, setKind] = useState<"doubles" | "alt">("doubles");
  // Follows the sidebar's sport switch; CFB has no paper trades, so it shows NBA.
  const appSport = useApp((st) => st.sport);
  const setAppSport = useApp((st) => st.setSport);
  const sport: "NBA" | "NFL" = appSport === "NFL" ? "NFL" : "NBA";
  useEffect(() => { try { if (localStorage.getItem("propsim-paper-kind") === "alt") setKind("alt"); } catch { /* storage blocked */ } }, []);
  useEffect(() => { if (sport === "NFL") setKind("alt"); }, [sport]); // NFL has no double-double market
  const pickKind = (k: "doubles" | "alt") => { setKind(k); try { localStorage.setItem("propsim-paper-kind", k); } catch { /* ignore */ } };
  const pickSport = (sp: "NBA" | "NFL") => setAppSport(sp);
  const sportOf = (b: PaperBet) => b.sport ?? "NBA";
  const kinds = sport === "NBA" ? ([["doubles", "Double-Doubles"], ["alt", "Alt Lines"]] as const) : ([["alt", "Alt Lines"]] as const);
  const load = () => fetch("/api/paper", { cache: "no-store" }).then((r) => r.json()).then((d) => { setEnabled(d.enabled !== false); setBets(d.bets ?? []); }).catch(() => setBets([]));
  useEffect(() => { void fetch("/api/paper/run", { cache: "no-store" }).catch(() => null).finally(load); }, []);

  const all = useMemo(() => (bets ?? []).filter((b) => kindOf(b) === kind && sportOf(b) === sport).sort((a, b) => b.start.localeCompare(a.start) || b.edge - a.edge), [bets, kind, sport]);
  const total = useMemo(() => summarizePaper(all), [all]);
  const byMarket = useMemo(() => {
    if (kind === "doubles") return ([["Double-double", "dd"], ["Triple-double", "td"]] as const).map(([l, k]) => [l, summarizePaper(all.filter((b) => b.market === k))] as [string, PaperSummary]);
    const labels = Array.from(new Set(all.map((b) => b.label ?? b.market))).sort();
    return labels.map((l) => [l, summarizePaper(all.filter((b) => (b.label ?? b.market) === l))] as [string, PaperSummary]);
  }, [all, kind]);
  const byEdge = useMemo(() => BUCKETS.map(([l, lo, hi]) => [l, summarizePaper(all.filter((b) => b.edge >= lo && b.edge < hi))] as [string, PaperSummary]), [all]);
  const filtered = all.filter((b) => filter === "all" || (filter === "open" ? b.status === "open" : b.status !== "open"));
  const betSort = useSort(filtered, {
    date: (b) => b.date, player: (b) => b.player, bet: (b) => b.line, book: (b) => b.book, odds: (b) => oddsKey(b.odds), prob: (b) => b.prob, edge: (b) => b.edge,
    close: (b) => oddsKey(b.close?.odds), clv: (b) => clv(b), proj: (b) => b.proj.mean ?? b.proj.pts, actual: (b) => (typeof b.actual === "number" ? b.actual : b.result?.pts),
    pl: (b) => (b.status === "won" || b.status === "lost" ? b.profit ?? 0 : null),
  }, ["player", "book"]);
  const shown = betSort.sorted;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <h1 className="page-title text-xl font-bold">Paper Trades</h1>
            <div className="flex rounded-lg border border-line bg-panel p-0.5 text-sm">
              {(["NBA", "NFL"] as const).map((sp) => (
                <button key={sp} onClick={() => pickSport(sp)} className={cx("rounded-md px-4 py-1.5", sport === sp ? "bg-panel-2 font-semibold text-fg" : "text-muted hover:text-fg")}>
                  {sp} <span className="text-xs text-dim">{(bets ?? []).filter((b) => sportOf(b) === sp).length}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex rounded-lg border border-line bg-panel p-0.5 text-sm">
            {kinds.map(([k, l]) => (
              <button key={k} onClick={() => pickKind(k)} className={cx("rounded-md px-4 py-1.5", kind === k ? "bg-panel-2 font-semibold text-fg" : "text-muted hover:text-fg")}>
                {l} <span className="text-xs text-dim">{(bets ?? []).filter((b) => kindOf(b) === k && sportOf(b) === sport).length}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          {kind === "doubles"
            ? <>NBA double-doubles and triple-doubles priced by our simulation (not the projection file&apos;s DD/TD numbers). Every play at {Math.round(PAPER_FLOOR * 100)}%+ edge is logged at the best book for $20.</>
            : <>{sport} alt-ladder lines at {Math.round(PAPER_FLOOR * 100)}%+ edge up to +{ALT_MAX_ODDS}, picked like the Plays tab&apos;s Alt lines (best rung per player and bet), logged at the best book for {sport === "NBA" ? "$20" : "$30"}.</>}
          {" "}The price is tracked until the start for closing line value, and each bet is graded from the ESPN box score. Checked every 15 minutes.
        </p>
      </div>
      {!enabled && <div className="rounded-lg border border-neg/40 bg-neg/10 px-4 py-3 text-sm text-neg">Storage isn&apos;t configured, so nothing can be logged.</div>}
      {bets == null ? <div className="text-muted">Loading…</div> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Bets" value={`${total.bets}`} sub={`${total.open} open`} />
            <Stat label="Record" value={`${total.won}–${total.lost}`} sub={total.voided ? `${total.voided} void (DNP)` : undefined} />
            <Stat label="Profit" value={money(total.profit)} cls={tone(total.profit)} sub={`$${total.staked.toFixed(0)} staked`} />
            <Stat label="ROI" value={pct(total.roi)} cls={tone(total.roi)} />
            <Stat label="Avg CLV" value={pct(total.avgClv)} cls={tone(total.avgClv)} sub="vs last price before tip" />
          </div>
          {total.bets > 0 && total.won + total.lost < 200 && (
            <p className="text-xs text-dim">{total.won + total.lost} settled. ROI needs roughly 200+ settled bets to mean much; CLV starts telling you something after ~50.</p>
          )}

          <section className="space-y-2"><div className="font-semibold">By market</div><SplitTable rows={byMarket} /></section>
          <section className="space-y-2"><div className="font-semibold">By edge</div><SplitTable rows={byEdge} /></section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-semibold">Bets</div>
              <div className="flex rounded-lg border border-line bg-panel p-0.5 text-xs">
                {(["all", "open", "settled"] as const).map((f) => (
                  <button key={f} onClick={() => setFilter(f)} className={cx("rounded-md px-3 py-1 capitalize", filter === f ? "bg-panel-2 font-semibold text-fg" : "text-muted")}>{f}</button>
                ))}
              </div>
            </div>
            {shown.length === 0 ? (
              <div className="rounded-xl border border-line bg-panel px-4 py-6 text-center text-sm text-muted">No bets logged yet. Plays appear once projections are uploaded and {kind === "doubles" ? "a DD or TD" : "an alt line"} edge reaches {Math.round(PAPER_FLOOR * 100)}%.</div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line bg-panel">
                <table className="w-full min-w-[980px] text-sm">
                  <thead className="bg-panel-2 text-xs text-muted">
                    <tr>{([["date", "Date"], ["player", "Player"], ["bet", "Bet"], ["book", "Book"], ["odds", "Odds"], ["prob", "Our %"], ["edge", "Edge"], ["close", "Close"], ["clv", "CLV"], ["proj", kind === "doubles" ? "Projection" : "Proj"], ["actual", kind === "doubles" ? "Result" : "Actual"], ["pl", "P/L"]] as const).map(([k, h], i) => <SortTh key={k} label={h} {...betSort.props(k)} align={i < 2 ? "left" : "center"} className={cx("px-3 py-2 font-medium", i < 2 ? "text-left" : "text-center", i === 0 && "pl-4")} />)}</tr>
                  </thead>
                  <tbody>
                    {shown.map((b) => {
                      const c = clv(b);
                      return (
                        <tr key={b.id} className="border-t border-line">
                          <td className="whitespace-nowrap px-3 py-2 pl-4 text-xs text-muted tabular-nums">{b.date.slice(5)}</td>
                          <td className="px-3 py-2"><span className="font-medium">{b.player}</span> <span className="text-xs text-dim">{b.team} vs {b.opp}</span></td>
                          <td className="whitespace-nowrap px-3 py-2 text-center">
                            {kindOf(b) === "doubles" ? `${b.market.toUpperCase()} ${b.side === "over" ? "Yes" : "No"}` : (
                              <><span className="text-muted">{b.label}</span> <span className="font-semibold">{b.side === "over" ? "o" : "u"}{b.line}</span>{b.main != null && <span className="ml-1 text-[10px] text-warn">main {b.main}</span>}</>
                            )}
                          </td>
                          <td className="px-3 py-2"><div className="flex justify-center"><BookBadge book={b.book} size="xs" /></div></td>
                          <td className="px-3 py-2 text-center font-semibold tabular-nums">{am(b.odds)}</td>
                          <td className="px-3 py-2 text-center tabular-nums">{(b.prob * 100).toFixed(1)}%</td>
                          <td className="px-3 py-2 text-center font-semibold tabular-nums text-pos">{pct(b.edge)}</td>
                          <td className="px-3 py-2 text-center tabular-nums text-muted">{b.close ? am(b.close.odds) : "—"}</td>
                          <td className={cx("px-3 py-2 text-center tabular-nums", tone(c))}>{pct(c)}</td>
                          <td className="px-3 py-2 text-center text-xs text-muted tabular-nums">{kindOf(b) === "doubles" ? [b.proj.pts, b.proj.reb, b.proj.ast].map((x) => (x == null ? "–" : x.toFixed(1))).join(" / ") : b.proj.mean != null ? b.proj.mean.toFixed(1) : "–"}</td>
                          <td className="px-3 py-2 text-center text-xs tabular-nums">
                            {b.status === "open" ? <span className="text-dim">{new Date(b.start) > new Date() ? "pregame" : "live"}</span>
                              : b.status === "void" ? "DNP"
                              : kindOf(b) === "doubles" ? `${b.result?.pts ?? 0} / ${b.result?.reb ?? 0} / ${b.result?.ast ?? 0}` : b.actual}
                          </td>
                          <td className={cx("px-3 py-2 text-center font-semibold tabular-nums", b.status === "won" ? "text-pos" : b.status === "lost" ? "text-neg" : "text-dim")}>
                            {b.status === "open" || b.status === "void" || b.status === "push" ? b.status : money(b.profit ?? 0)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {kind === "doubles" && <p className="text-xs text-dim">Projection and result are points / rebounds / assists.</p>}
          </section>
        </>
      )}
    </div>
  );
}
