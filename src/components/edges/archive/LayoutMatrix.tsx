"use client";
import { useState } from "react";
import { useApp } from "@/store/app";
import { marketsFor } from "@/lib/markets";
import type { EdgeOpp, PlayerEdges } from "@/lib/edges";
import { formatPct } from "@/lib/odds";
import { cx, edgeBg } from "../../ui";
import { OppPrice, PickButton, PlayerHead, Slip, isPicked } from "../common";

/** B: players × markets heat map. Click a cell to see the price and pick it. */
export default function LayoutMatrix({ players }: { players: PlayerEdges[] }) {
  const sport = useApp((s) => s.sport);
  const slip = useApp((s) => s.slip);
  const [sel, setSel] = useState<EdgeOpp | null>(null);
  const used = new Set(players.flatMap((p) => p.opps.map((o) => o.e.market.key)));
  const cols = marketsFor(sport).filter((m) => used.has(m.key));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-3">
        <div className="overflow-auto rounded-xl border border-line bg-panel">
          <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
            <thead className="sticky top-0 z-20">
              <tr className="bg-panel-2 text-[11px] uppercase tracking-wide text-muted">
                <th className="sticky left-0 z-30 min-w-52 border-b border-r border-line bg-panel-2 px-3 py-2 text-left">Player</th>
                {cols.map((m) => <th key={m.key} className="min-w-20 border-b border-line px-2 py-2 text-center" title={m.label}>{m.short}</th>)}
              </tr>
            </thead>
            <tbody>
              {players.map((pl) => {
                const picked = slip[pl.playerId];
                return (
                  <tr key={pl.playerId} className="group">
                    <td className={cx("sticky left-0 z-10 border-b border-r border-line bg-panel px-3 py-1.5 group-hover:bg-panel-2", picked && "shadow-[inset_3px_0_0_#22c55e]")}>
                      <PlayerHead e={pl.e} size={28} />
                    </td>
                    {cols.map((m) => {
                      const opps = pl.opps.filter((o) => o.e.market.key === m.key);
                      if (!opps.length) return <td key={m.key} className="border-b border-line text-center text-dim">·</td>;
                      return (
                        <td key={m.key} className="border-b border-line p-0.5">
                          {opps.map((o) => {
                            const on = isPicked(slip, o);
                            const isBest = o.key === pl.best.key;
                            return (
                              <button
                                key={o.key}
                                onClick={() => setSel(o)}
                                className={cx("block w-full rounded px-1.5 py-1 text-center font-semibold tabular-nums", on && "ring-2 ring-pos", sel?.key === o.key && !on && "ring-1 ring-fg/60", picked && !on && "opacity-40")}
                                style={{ background: edgeBg(o.edge) }}
                              >
                                <span className={o.side === "over" ? "text-pos" : "text-neg"}>{o.side === "over" ? "O" : "U"}</span> {formatPct(o.edge, 0)}{isBest ? " ★" : ""}
                              </button>
                            );
                          })}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-dim">★ = player&apos;s highest edge. Green outline = in your slip. Click any cell to see the price and pick it.</p>
      </div>
      <div className="space-y-3 lg:sticky lg:top-16 lg:self-start">
        {sel && (
          <div className="rounded-xl border border-line bg-panel p-3">
            <PlayerHead e={sel.e} size={30} />
            <div className="mt-2 flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">{sel.label}{sel.e.prop.alt ? " (alt)" : ""}</div>
                <OppPrice o={sel} />
              </div>
              <div className="text-right">
                <div className="text-lg font-bold text-pos">{formatPct(sel.edge)}</div>
                <PickButton o={sel} compact />
              </div>
            </div>
          </div>
        )}
        <Slip />
      </div>
    </div>
  );
}
