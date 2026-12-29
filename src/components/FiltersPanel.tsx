"use client";
import { useApp, type HitWindow } from "@/store/app";
import { BOOKS } from "@/lib/types";
import type { SlateBase } from "@/lib/data/provider";
import { CheckRow, ROW } from "./plays/common";
import { BookBadge, cx } from "./ui";

const NBA_POS = ["PG", "SG", "SF", "PF", "C"];
const FB_POS = ["QB", "RB", "WR", "TE", "K", "LB", "DL", "DB"];
const WINDOWS: [HitWindow, string][] = [["l5", "Last 5"], ["l10", "Last 10"], ["l20", "Last 20"], ["season", "Season"], ["h2h", "Vs Opponent"]];
const box = "h-8 rounded-lg border border-line bg-bg px-2.5 font-semibold text-fg outline-none placeholder:font-normal placeholder:text-dim";

/** Lowest and highest allowed value on one row; blank means no limit. */
function RangeRow({ label, title, min, max, onMin, onMax }: { label: string; title?: string; min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void }) {
  return (
    <div className={ROW} title={title}>
      {label}
      <span className="flex items-center gap-1.5">
        <input aria-label={`${label}, lowest`} inputMode="text" placeholder="Min" value={min} onChange={(ev) => onMin(ev.target.value)} className={cx(box, "w-16 text-right")} />
        <span className="text-dim">to</span>
        <input aria-label={`${label}, highest`} inputMode="text" placeholder="Max" value={max} onChange={(ev) => onMax(ev.target.value)} className={cx(box, "w-16 text-right")} />
      </span>
    </div>
  );
}

/** The Props filters, shown inside the shared Filters button. */
export default function PropFilters({ slate, priced = true, trends }: { trends?: boolean /* Plays without projections: only the rows the shared bet filters don't cover */; slate: SlateBase; priced?: boolean /* off: no fair odds, so the edge and projection filters are left out */ }) {
  const { filters: f, setFilters, resetFilters, sport } = useApp();
  const teams = Array.from(new Set(slate.games.flatMap((g) => [g.awayId, g.homeId]))).map((id) => slate.teams[id]).sort((a, b) => a.abbr.localeCompare(b.abbr));
  return (
    <>
      <label className={ROW}>Team
        <select className={cx(box, "max-w-44")} value={f.team} onChange={(ev) => setFilters({ team: ev.target.value })}>
          <option value="">All Teams</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {!trends && <>
      <label className={ROW}>Position
        <select className={box} value={f.position} onChange={(ev) => setFilters({ position: ev.target.value })}>
          <option value="">All</option>
          {(sport === "NBA" ? NBA_POS : FB_POS).map((p) => <option key={p}>{p}</option>)}
        </select>
      </label>
      <div className={ROW}>Side
        <span className="flex h-8 rounded-lg border border-line bg-bg p-0.5">
          {(["auto", "over", "under"] as const).map((s) => (
            <button key={s} aria-pressed={f.side === s} onClick={() => setFilters({ side: s })} className={cx("rounded-md px-2.5 text-[13px] capitalize", f.side === s ? "bg-panel-2 font-semibold text-strong" : "hover:text-fg")}>{s === "auto" ? "Best" : s}</button>
          ))}
        </span>
      </div>
      {priced && <label className={ROW}>Minimum edge
        <span className="flex h-8 items-center gap-1 rounded-lg border border-line bg-bg px-2.5">
          <input inputMode="decimal" placeholder="Any" value={f.minEdge} onChange={(ev) => setFilters({ minEdge: ev.target.value })} className="w-12 bg-transparent text-right font-semibold text-fg outline-none placeholder:font-normal placeholder:text-dim" />%
        </span>
      </label>}
      <div className={ROW}>Minimum hit rate
        <span className="flex items-center gap-1.5">
          <select aria-label="Hit rate over" className={cx(box, "px-1.5")} value={f.hitWindow} onChange={(ev) => setFilters({ hitWindow: ev.target.value as HitWindow })}>
            {WINDOWS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <span className="flex h-8 items-center gap-1 rounded-lg border border-line bg-bg px-2">
            <input aria-label="Minimum hit rate" type="number" min={0} max={100} step={10} value={f.minHit} onChange={(ev) => setFilters({ minHit: Math.min(100, Math.max(0, +ev.target.value || 0)) })} className="w-9 bg-transparent text-right font-semibold text-fg outline-none" />%
          </span>
        </span>
      </div>
      <RangeRow label="Defense Rank" title={`1 = toughest defense against the position, ${slate.dvpTeams} = softest`} min={f.dvpMin} max={f.dvpMax} onMin={(v) => setFilters({ dvpMin: v })} onMax={(v) => setFilters({ dvpMax: v })} />
      </>}
      <RangeRow label="Line" min={f.lineMin} max={f.lineMax} onMin={(v) => setFilters({ lineMin: v })} onMax={(v) => setFilters({ lineMax: v })} />
      {!trends && <>
      <RangeRow label="Odds" title="For example -200 to +300" min={f.oddsMin} max={f.oddsMax} onMin={(v) => setFilters({ oddsMin: v.replace("+", "") })} onMax={(v) => setFilters({ oddsMax: v.replace("+", "") })} />
      <CheckRow label="Include Alternate Lines" on={f.includeAlts} onChange={(v) => setFilters({ includeAlts: v })} />
      {priced && <CheckRow label="Only Props with a Projection" on={f.onlyProjected} onChange={(v) => setFilters({ onlyProjected: v })} />}
      </>}
      <details className="text-[13.5px] text-muted">
        <summary className="flex min-h-9 cursor-pointer items-center justify-between">Priced At <b className="font-semibold text-fg">{f.books.length ? `${f.books.length} ${f.books.length === 1 ? "Book" : "Books"}` : "Any Book"}</b></summary>
        <div className="rounded-lg border border-line bg-bg p-1.5">
          {BOOKS.map((b) => (
            <label key={b.key} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-panel-2">
              <input type="checkbox" checked={f.books.includes(b.key)} onChange={(ev) => setFilters({ books: ev.target.checked ? [...f.books, b.key] : f.books.filter((x) => x !== b.key) })} className="accent-[var(--color-fg)]" />
              <BookBadge book={b.key} size="sm" className="text-fg" />
            </label>
          ))}
        </div>
      </details>
      {!trends && <button onClick={resetFilters} className="h-9 w-full rounded-lg border border-line text-[13px] font-semibold text-muted hover:text-fg">Reset Filters</button>}
    </>
  );
}
