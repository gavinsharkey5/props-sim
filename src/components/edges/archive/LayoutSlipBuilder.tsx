"use client";
import { useApp } from "@/store/app";
import type { EdgeOpp, PlayerEdges } from "@/lib/edges";
import { formatOdds, formatPct } from "@/lib/odds";
import { BookBadge, Headshot, cx } from "../../ui";
import { EdgePill, OppPrice, PickButton, isPicked, toPick } from "../common";

/** C: flat list of every edge on the left; one suggested bet per player on the right, swappable. */
export default function LayoutSlipBuilder({ opps, players }: { opps: EdgeOpp[]; players: PlayerEdges[] }) {
  const { slip, pick, unpick, set, settings } = useApp();
  const fmt = settings.oddsFormat;
  const useSuggestions = () => {
    const next = { ...slip };
    for (const pl of players) next[pl.playerId] = toPick(pl.best, settings.bankroll);
    set({ slip: next });
  };
  const inSlip = players.filter((p) => slip[p.playerId]);
  const total = Object.values(slip).reduce((a, p) => a + p.stake, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
      <div className="min-w-0 rounded-xl border border-line bg-panel">
        <div className="border-b border-line px-4 py-3 text-sm font-semibold">All edges <span className="font-normal text-muted">{opps.length}</span></div>
        <div className="max-h-[calc(100vh-230px)] divide-y divide-line/50 overflow-y-auto">
          {opps.map((o) => {
            const picked = slip[o.e.player.id];
            const on = isPicked(slip, o);
            return (
              <div key={o.key} className={cx("flex items-center gap-3 px-4 py-2", picked && !on && "opacity-45", on && "bg-pos/5")}>
                <Headshot name={o.e.player.name} color={o.e.team.color} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm"><b>{o.e.player.name}</b> <span className="text-muted">{o.label}</span>{o.e.prop.alt && <span className="ml-1 rounded bg-line px-1 text-[10px] text-muted">ALT</span>}</div>
                  <div className="text-[11px] text-dim">{o.e.team.abbr} vs {o.e.opp.abbr}</div>
                </div>
                <OppPrice o={o} />
                <EdgePill edge={o.edge} />
                <PickButton o={o} compact />
              </div>
            );
          })}
        </div>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-16 lg:self-start">
        <div className="rounded-xl border border-line bg-panel">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold">Suggested slip <span className="text-xs font-normal text-muted">best edge per player</span></h2>
            <button onClick={useSuggestions} className="rounded-md bg-pos px-2.5 py-1 text-xs font-semibold text-black">Use all {players.length}</button>
          </div>
          <div className="max-h-[calc(100vh-330px)] divide-y divide-line/50 overflow-y-auto">
            {players.map((pl) => {
              const cur = slip[pl.playerId];
              const value = cur ? pl.opps.findIndex((o) => isPicked(slip, o)) : -1;
              return (
                <div key={pl.playerId} className="flex items-center gap-2 px-4 py-2">
                  <input
                    type="checkbox"
                    className="accent-green-500"
                    checked={!!cur}
                    onChange={() => (cur ? unpick(pl.playerId) : pick(toPick(pl.best, settings.bankroll)))}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{pl.e.player.name}</div>
                    <select
                      value={value >= 0 ? value : 0}
                      onChange={(ev) => pick(toPick(pl.opps[+ev.target.value], settings.bankroll))}
                      className="mt-0.5 h-7 w-full rounded-md border border-line bg-panel-2 px-1.5 text-xs"
                    >
                      {pl.opps.map((o, i) => (
                        <option key={o.key} value={i}>{i === 0 ? "★ " : ""}{o.label} · {formatOdds(o.odds, fmt)} · {formatPct(o.edge)}</option>
                      ))}
                    </select>
                  </div>
                  {cur ? (
                    <div className="text-right text-xs">
                      <BookBadge book={cur.book} size="xs" className="text-muted" />
                      <div className="font-semibold">${cur.stake}</div>
                    </div>
                  ) : <span className="w-14 text-right text-[11px] text-dim">{pl.opps.length} opt</span>}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs">
            <span className="text-muted">{inSlip.length} of {players.length} players · total ${total.toLocaleString()}</span>
            <button onClick={() => set({ slip: {} })} className="text-muted hover:text-neg">Clear</button>
          </div>
        </div>
      </aside>
    </div>
  );
}
