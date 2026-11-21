"use client";
import { useApp } from "@/store/app";
import { overlapClusters, type PlayerEdges } from "@/lib/edges";
import { formatOdds } from "@/lib/odds";
import { cx } from "../ui";
import { EdgePill, OppPrice, PickButton, PlayerHead, Slip, isPicked } from "./common";

/** A: one card per player with every market that clears the threshold. */
export default function LayoutCards({ players }: { players: PlayerEdges[] }) {
  const slip = useApp((s) => s.slip);
  const fmt = useApp((s) => s.settings.oddsFormat);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="grid content-start gap-3 xl:grid-cols-2">
        {players.map((pl) => {
          const picked = slip[pl.playerId];
          const clusters = overlapClusters(pl.opps);
          return (
            <section key={pl.playerId} className={cx("rounded-xl border bg-panel", picked ? "border-pos/50" : "border-line")}>
              <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
                <PlayerHead e={pl.e} />
                <span className="shrink-0 rounded-md bg-panel-2 px-2 py-1 text-[11px] text-muted">{pl.opps.length} edge{pl.opps.length > 1 ? "s" : ""}</span>
              </div>
              <ul className="divide-y divide-line/50">
                {pl.opps.map((o, i) => {
                  const on = isPicked(slip, o);
                  return (
                    <li key={o.key} className={cx("flex items-center gap-2 px-3 py-2", picked && !on && "opacity-45", on && "bg-pos/5")}>
                      <span className={cx("w-4 text-center text-xs", i === 0 ? "text-yellow-400" : "text-dim")}>{i === 0 ? "★" : i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                          <span className={o.side === "over" ? "text-pos" : "text-neg"}>{o.label.split(" ").slice(0, o.e.market.binary ? 1 : 2).join(" ")}</span>
                          <span className="truncate">{o.e.market.label}</span>
                          {o.e.prop.alt && <span className="rounded bg-line px-1 text-[10px] text-muted">ALT</span>}
                        </div>
                        <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-[11px] text-dim">
                          <OppPrice o={o} />
                          <span>fair {formatOdds(o.side === "over" ? o.e.books.find((b) => b.line === o.line)?.fairOver : o.e.books.find((b) => b.line === o.line)?.fairUnder, fmt)}</span>
                          {o.altCount > 0 && <span>+{o.altCount} more line{o.altCount > 1 ? "s" : ""}</span>}
                        </div>
                      </div>
                      <EdgePill edge={o.edge} />
                      <PickButton o={o} compact />
                    </li>
                  );
                })}
              </ul>
              {clusters.length > 0 && (
                <div className="border-t border-line px-3 py-2 text-[11px] text-warn">
                  {clusters.map((c, i) => (
                    <div key={i}>⚠ {c.map((o) => `${o.side === "over" ? "O" : "U"} ${o.e.market.short}`).join(", ")} lean the same way on shared stats — effectively one bet.</div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <div className="lg:sticky lg:top-16 lg:self-start"><Slip /></div>
    </div>
  );
}
