"use client";
import { useMemo } from "react";
import { useApp } from "@/store/app";
import { applyFilters, activeFilterCount } from "@/lib/filter";
import { marketsFor, MARKET_BY_KEY, MARKET_GROUPS } from "@/lib/markets";
import type { EvalProp } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import DataStatus from "./DataStatus";
import FiltersPanel from "./FiltersPanel";
import GameStrip from "./GameStrip";
import ProjectionPicker from "./ProjectionPicker";
import PropTable from "./PropTable";
import { FiltersButton } from "./plays/common";

/** Props: every main line with its recent games, matchup and edge. */
export default function CardView({ slate, evals, hasProjections }: { slate: SlateBase; evals: EvalProp[]; hasProjections: boolean }) {
  const { sport, filters, market, selectedGames, settings, set, resetFilters } = useApp();
  const rows = useMemo(() => applyFilters(evals, filters, market, selectedGames), [evals, filters, market, selectedGames]);
  const n = activeFilterCount(filters);
  const groups = useMemo(() => {
    const has = new Set(evals.filter((e) => !e.prop.alt).map((e) => e.market.key));
    const gs = MARKET_GROUPS[sport === "NBA" ? "NBA" : "FB"].map((g) => ({ label: g.label, keys: g.keys.filter((k) => has.has(k)) })).filter((g) => g.keys.length);
    const used = new Set(gs.flatMap((g) => g.keys));
    const rest = marketsFor(sport).map((m) => m.key).filter((k) => has.has(k) && !used.has(k));
    return rest.length ? [...gs, { label: "Other", keys: rest }] : gs;
  }, [evals, sport]);
  const listed = market === "all" || groups.some((g) => g.keys.includes(market));
  const source = settings.fairSource === "sharp" ? "Fair odds from sharp books" : settings.fairSource === "blend" ? `Fair odds ${Math.round(settings.projWeight * 100)}% from your projections` : "";
  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]">{rows.length.toLocaleString("en-US")} {sport} {rows.length === 1 ? "Prop" : "Props"}</h1>
          <p className="mt-1 text-[14px] text-muted">{[market === "all" ? "All markets" : MARKET_BY_KEY[market]?.label ?? market, source].filter(Boolean).join(" · ")}</p>
        </div>
        <DataStatus sport={sport} />
      </div>

      <div className="mt-5"><GameStrip slate={slate} bare /></div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <label className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted">
          Market
          <select value={market} onChange={(ev) => set({ market: ev.target.value })} className="max-w-[11rem] truncate bg-transparent font-semibold text-fg outline-none">
            <option value="all">All markets</option>
            {!listed && <option value={market}>{MARKET_BY_KEY[market]?.label ?? market}</option>}
            {groups.map((g) => <optgroup key={g.label} label={g.label}>{g.keys.map((k) => <option key={k} value={k}>{MARKET_BY_KEY[k].label}</option>)}</optgroup>)}
          </select>
        </label>
        <FiltersButton count={n}><FiltersPanel slate={slate} /></FiltersButton>
        <div className="ml-auto flex items-center gap-2"><ProjectionPicker toolbar /></div>
      </div>

      {!hasProjections && settings.fairSource === "proj" && (
        <p className="mt-4 rounded-lg bg-panel px-3 py-2 text-[13px] text-muted">Projection, fair odds and edge fill in once you upload projections, or switch the fair odds source to Sharp No-Vig in Settings.</p>
      )}
      <div className="mt-4">
        {rows.length ? <PropTable rows={rows} dvpTeams={slate.dvpTeams} /> : (
          <div className="rounded-xl bg-panel p-10 text-center text-[14px] text-muted">
            No props match. {n > 0 && <button onClick={resetFilters} className="font-semibold text-fg underline underline-offset-2">Reset filters</button>}
          </div>
        )}
      </div>
    </div>
  );
}
