"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/store/app";
import { applyFilters, activeFilterCount } from "@/lib/filter";
import { marketsFor, MARKET_BY_KEY, MARKET_GROUPS } from "@/lib/markets";
import type { EvalProp } from "@/lib/evaluate";
import type { SlateBase } from "@/lib/data/provider";
import DataStatus from "./DataStatus";
import FiltersPanel from "./FiltersPanel";
import GameStrip from "./GameStrip";
import ProjectionPicker from "./ProjectionPicker";
import PropTable, { SORTS, sortFor } from "./PropTable";
import { FiltersButton, PickRow, FilterRow, SortPick } from "./plays/common";
import { SportTitleLogo } from "./shell/nav";
import { UploadInline } from "./LoadProjections";
import { ISearch } from "./icons";
import { cx } from "./ui";
import { useProjections } from "@/lib/useProjections";
import { isTrend, withoutEdgeFilters } from "@/lib/recent";

/** Props: every main line with its recent games, matchup and edge. `trends`: the Plays page without projections, only lines that have been hitting. */
export default function CardView({ slate, evals: all, trends }: { slate: SlateBase; evals: EvalProp[]; trends?: boolean }) {
  const { sport, filters: saved, market, selectedGames, settings, set, resetFilters } = useApp();
  const hasSets = useApp((s) => s.projectionSets.some((x) => x.sport === s.sport && !x.sample)); // a file to switch to
  const { isDefault } = useProjections(sport); // until a file is in use, Upload sits beside Filters
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(sortFor("l10")); // Plays without projections: Sort sits beside Market on phones, with Filters under them
  const priced = useMemo(() => all.some((e) => e.fair), [all]);
  const evals = useMemo(() => (trends ? all.filter(isTrend) : all), [all, trends]);
  const filters = useMemo(() => (priced ? saved : withoutEdgeFilters(saved)), [priced, saved]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return applyFilters(evals, filters, market, selectedGames).filter((e) => !t || `${e.player.name} ${e.team.abbr} ${e.team.name}`.toLowerCase().includes(t));
  }, [evals, filters, market, selectedGames, q]);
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
  const marketPick = (
    <label className={cx("flex h-9 items-center gap-1.5 rounded-lg bg-panel px-3 text-[13px] text-muted sm:shrink-0", trends ? "max-sm:min-w-[10.5rem] max-sm:flex-1 sm:min-w-0" : "shrink-0")}>
      <span className={trends ? "@[980px]:hidden @[1120px]:inline" : undefined}>Market</span>
      <select aria-label="Market" value={market} onChange={(ev) => set({ market: ev.target.value })} className="min-w-0 max-w-[11rem] truncate bg-transparent font-semibold text-fg outline-none">
        <option value="all">All Markets</option>
        {!listed && <option value={market}>{MARKET_BY_KEY[market]?.label ?? market}</option>}
        {groups.map((g) => <optgroup key={g.label} label={g.label}>{g.keys.map((k) => <option key={k} value={k}>{MARKET_BY_KEY[k].label}</option>)}</optgroup>)}
      </select>
    </label>
  );
  return (
    <div className="mx-auto max-w-[1400px] pb-6 pt-2">
      {trends ? <h1 className="sr-only">{sport} Plays</h1> : (
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> {rows.length.toLocaleString("en-US")} {rows.length === 1 ? "Prop" : "Props"}</h1>
            {source && priced && <p className="mt-1 text-[14px] text-muted">{source}</p>}
          </div>
          <DataStatus sport={sport} />
        </div>
      )}

      <GameStrip slate={slate} bare phoneStatus={trends} />

      <div className="@container mt-5"><div className={cx("flex flex-wrap items-center gap-2", trends && "@[980px]:flex-nowrap")}>
        {trends && (
          <div className="relative w-full sm:w-64 @[980px]:w-[196px] @[980px]:min-w-32 @[1200px]:w-64">
            <ISearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dim" />
            <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Search players, teams…" aria-label="Search players, teams" className="h-9 w-full rounded-lg border border-line bg-panel pl-8 pr-3 text-[13px] text-fg outline-none placeholder:text-dim focus:border-pos/60" />
          </div>
        )}
        {trends ? <PickRow>{marketPick}<SortPick className="sm:hidden" value={sort.key} options={SORTS.filter(([k]) => k !== "edge")} onChange={(k) => setSort(sortFor(k))} /></PickRow> : marketPick}
        <FilterRow>
        <FiltersButton count={n}><FiltersPanel slate={slate} priced={priced} /></FiltersButton>
        {hasSets && isDefault && <ProjectionPicker toolbar fileOnly />}
        <UploadInline bare={hasSets} className={trends ? "@[980px]:mx-auto" : undefined} />
        <div className={cx("shrink-0 items-center gap-x-3 gap-y-2 sm:flex-wrap", trends && isDefault ? "hidden @[980px]:flex" /* just the badge; no auto margin, so Upload centers between Filters and it */ : "ml-auto flex")}>
          {trends && <div className="hidden @[980px]:block"><DataStatus sport={sport} stacked /></div>}
          {!isDefault && <ProjectionPicker toolbar />}
        </div>
        </FilterRow>
      </div></div>

      <div className="mt-4">
        {rows.length ? <PropTable rows={rows} dvpTeams={slate.dvpTeams} {...(trends && { sort, onSort: setSort, status: <DataStatus sport={sport} stacked /> })} /> : (
          <div className="rounded-xl bg-panel p-10 text-center text-[14px] text-muted">
            No {trends ? "trends" : "props"} match. {n > 0 && <button onClick={resetFilters} className="font-semibold text-fg underline underline-offset-2">Reset Filters</button>}
          </div>
        )}
      </div>
    </div>
  );
}
