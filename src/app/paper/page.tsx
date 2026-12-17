"use client";
import { useEffect, useMemo, useState } from "react";
import { clv, summarizePaper, PAPER_FLOOR, PAPER_STAKE, type PaperBet, type PaperSummary } from "@/lib/paper/types";
import { BookBadge, cx } from "@/components/ui";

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

function SplitTable({ rows }: { rows: [string, PaperSummary][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-panel-2 text-xs text-muted">
          <tr>{["", "Bets", "Record", "Staked", "Profit", "ROI", "Avg edge", "Avg CLV"].map((h, i) => <th key={i} className={cx("px-3 py-2 font-medium", i ? "text-center" : "pl-4 text-left")}>{h}</th>)}</tr>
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
  const load = () => fetch("/api/paper", { cache: "no-store" }).then((r) => r.json()).then((d) => { setEnabled(d.enabled !== false); setBets(d.bets ?? []); }).catch(() => setBets([]));
  useEffect(() => { void fetch("/api/paper/run", { cache: "no-store" }).catch(() => null).finally(load); }, []);

  const all = useMemo(() => [...(bets ?? [])].sort((a, b) => b.start.localeCompare(a.start) || b.edge - a.edge), [bets]);
  const total = useMemo(() => summarizePaper(all), [all]);
  const byMarket = useMemo(() => ([["Double-double", "dd"], ["Triple-double", "td"]] as const).map(([l, k]) => [l, summarizePaper(all.filter((b) => b.market === k))] as [string, PaperSummary]), [all]);
  const byEdge = useMemo(() => BUCKETS.map(([l, lo, hi]) => [l, summarizePaper(all.filter((b) => b.edge >= lo && b.edge < hi))] as [string, PaperSummary]), [all]);
  const shown = all.filter((b) => filter === "all" || (filter === "open" ? b.status === "open" : b.status !== "open"));

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <div>
        <h1 className="page-title text-xl font-bold">Paper trades</h1>
        <p className="mt-1 text-sm text-muted">
          NBA double-doubles and triple-doubles priced by our simulation (not the projection file&apos;s DD/TD numbers). Every play at {Math.round(PAPER_FLOOR * 100)}%+ edge is logged at the best book
          for ${PAPER_STAKE}, its price is tracked until tip for closing line value, and it&apos;s graded from the ESPN box score. Checked every 15 minutes.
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
              <div className="rounded-xl border border-line bg-panel px-4 py-6 text-center text-sm text-muted">No bets logged yet. Plays appear once today&apos;s NBA projections are uploaded and a DD or TD edge reaches {Math.round(PAPER_FLOOR * 100)}%.</div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line bg-panel">
                <table className="w-full min-w-[980px] text-sm">
                  <thead className="bg-panel-2 text-xs text-muted">
                    <tr>{["Date", "Player", "Bet", "Book", "Odds", "Our %", "Edge", "Close", "CLV", "Projection", "Result", "P/L"].map((h, i) => <th key={h} className={cx("px-3 py-2 font-medium", i < 2 ? "text-left" : "text-center", i === 0 && "pl-4")}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {shown.map((b) => {
                      const c = clv(b);
                      return (
                        <tr key={b.id} className="border-t border-line">
                          <td className="px-3 py-2 pl-4 text-xs text-muted tabular-nums">{b.date.slice(5)}</td>
                          <td className="px-3 py-2"><span className="font-medium">{b.player}</span> <span className="text-xs text-dim">{b.team} vs {b.opp}</span></td>
                          <td className="px-3 py-2 text-center">{b.market.toUpperCase()} {b.side === "over" ? "Yes" : "No"}</td>
                          <td className="px-3 py-2"><div className="flex justify-center"><BookBadge book={b.book} size="xs" /></div></td>
                          <td className="px-3 py-2 text-center font-semibold tabular-nums">{am(b.odds)}</td>
                          <td className="px-3 py-2 text-center tabular-nums">{(b.prob * 100).toFixed(1)}%</td>
                          <td className="px-3 py-2 text-center font-semibold tabular-nums text-pos">{pct(b.edge)}</td>
                          <td className="px-3 py-2 text-center tabular-nums text-muted">{b.close ? am(b.close.odds) : "—"}</td>
                          <td className={cx("px-3 py-2 text-center tabular-nums", tone(c))}>{pct(c)}</td>
                          <td className="px-3 py-2 text-center text-xs text-muted tabular-nums">{[b.proj.pts, b.proj.reb, b.proj.ast].map((x) => (x == null ? "–" : x.toFixed(1))).join(" / ")}</td>
                          <td className="px-3 py-2 text-center text-xs tabular-nums">{b.result ? (b.result.min > 0 ? `${b.result.pts} / ${b.result.reb} / ${b.result.ast}` : "DNP") : <span className="text-dim">{new Date(b.start) > new Date() ? "pregame" : "live"}</span>}</td>
                          <td className={cx("px-3 py-2 text-center font-semibold tabular-nums", b.status === "won" ? "text-pos" : b.status === "lost" ? "text-neg" : "text-dim")}>
                            {b.status === "open" ? "open" : b.status === "void" ? "void" : money(b.profit ?? 0)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-dim">Projection and result are points / rebounds / assists.</p>
          </section>
        </>
      )}
    </div>
  );
}
