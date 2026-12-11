"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { marketStats } from "@/lib/markets";
import { formatOdds, formatPct, type OddsFormat } from "@/lib/odds";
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
  const [open, setOpen] = useState<Set<string>>(new Set());

  const players = useMemo(() => {
    const by = new Map<string, MarketRow[]>();
    for (const e of evals) {
      if (e.prop.alt) continue;
      const over = e.side === "over";
      const bks = e.books
        .filter((b) => b.line === e.line && (over ? b.over : b.under) != null)
        .map((b) => ({ book: b.book, odds: (over ? b.over : b.under)!, edge: (over ? b.edgeOver : b.edgeUnder) ?? null }))
        .sort((a, b) => b.odds - a.odds);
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
  }, [evals]);

  const overlaps = (a: MarketRow, b: MarketRow) =>
    a.over === b.over && a.e.market.key !== b.e.market.key && marketStats(a.e.market).some((s) => marketStats(b.e.market).includes(s));
  const tint = (x: number | null) => (x == null || x < 0.03 ? undefined : x >= 0.2 ? "rgba(34,197,94,0.30)" : x >= 0.1 ? "rgba(34,197,94,0.17)" : "rgba(34,197,94,0.08)");
  const edgeCls = (x: number | null) => (x == null ? "text-dim" : x >= 0.2 ? "text-[#4ade80]" : x > 0 ? "text-fg" : "text-[#f87171]");
  const SHOW = 6;

  if (!players.length) return <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">No props match.</div>;

  return (
    <div className="h-[calc(100vh-190px)] min-h-[400px] space-y-2 overflow-auto pr-1">
      {players.map((rows) => {
        const p = rows[0].e;
        const expanded = open.has(p.player.id);
        const shown = expanded ? rows : rows.slice(0, SHOW);
        return (
          <section key={p.player.id} className="overflow-hidden rounded-xl border border-line bg-panel">
            <header className="flex items-center gap-3 border-b border-line bg-panel-2 px-4 py-2.5">
              <Headshot name={p.player.name} color={p.team.color} size={34} src={p.player.headshot} />
              <div className="min-w-0 flex-1">
                <Link href={`/player/${p.player.id}`} className="text-[15px] font-semibold text-white hover:text-pos">{p.player.name}</Link>
                <div className="text-[12px] text-muted">{p.player.pos} · {p.team.abbr} {p.game.homeId === p.team.id ? "vs" : "@"} {p.opp.abbr} · {fmtDay(p.game.start)} {fmtTime(p.game.start)}</div>
              </div>
              <span className="text-[12px] text-muted">{rows.length} Markets</span>
            </header>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="w-[22%] px-4 py-1.5">Market</th>
                  <th className="w-[9%] px-2 text-right">Proj</th>
                  <th className="w-[14%] px-2">Bet</th>
                  <th className="w-[11%] px-2 text-center">Edge %</th>
                  <th className="w-[9%] px-2 text-right">Fair</th>
                  <th className="px-2">Price · Book</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => {
                  const coveredBy = i > 0 && r.edge != null && r.edge > 0 ? rows.slice(0, i).find((x) => (x.edge ?? 0) > 0 && overlaps(x, r)) : undefined;
                  const proj = r.e.projection;
                  return (
                    <tr key={r.e.prop.id} className={cx("border-t border-line/60", coveredBy && "opacity-60")}>
                      <td className="px-4 py-1.5">
                        <span className="flex items-center gap-2">
                          {i === 0 && (r.edge ?? 0) > 0 ? <span className="text-yellow-400" title="Best market for this player">★</span> : <span className="w-3" />}
                          <span className="font-medium text-fg">{r.e.market.label}</span>
                          {coveredBy && <span className="rounded bg-warn/15 px-1 text-[10px] text-warn" title={`Same lean as ${coveredBy.lean} ${coveredBy.e.market.label}, which has the bigger edge — effectively the same bet`}>Overlaps {coveredBy.e.market.label}</span>}
                        </span>
                      </td>
                      <td className="px-2 text-right font-semibold tabular-nums text-fg">{proj == null ? "—" : r.e.market.binary ? `${(proj * 100).toFixed(0)}%` : proj.toFixed(1)}</td>
                      <td className="px-2"><span className={cx("whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-semibold", r.over ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg")}>{r.lean}</span></td>
                      <td className="px-2 text-center"><span className={cx("inline-flex min-w-16 justify-center rounded-md px-1.5 py-0.5 font-bold tabular-nums", edgeCls(r.edge))} style={{ background: tint(r.edge) }}>{formatPct(r.edge)}</span></td>
                      <td className="px-2 text-right tabular-nums text-muted">{formatOdds(r.fair, fmt)}</td>
                      <td className="px-2 py-1">
                        {r.best ? (
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <span className="inline-flex min-w-[58px] justify-center rounded-md bg-[#232836] px-2 py-0.5 text-[15px] font-bold tabular-nums text-white">{formatOdds(r.best.odds, fmt)}</span>
                            <BookBadge book={r.best.book} size="md" className="font-semibold text-white" />
                            <span className="text-[11px] text-dim">{r.bookCount > 1 ? `+${r.bookCount - 1} more book${r.bookCount > 2 ? "s" : ""}` : "only book"}</span>
                          </span>
                        ) : <span className="text-dim">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > SHOW && (
              <button onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(p.player.id)) n.delete(p.player.id); else n.add(p.player.id); return n; })} className="w-full border-t border-line/60 py-1.5 text-[12px] text-muted hover:text-fg">
                {expanded ? "Show Less" : `Show All ${rows.length} Markets`}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
