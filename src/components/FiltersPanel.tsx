"use client";
import { useApp, type HitWindow } from "@/store/app";
import { BOOKS } from "@/lib/types";
import type { SlateBase } from "@/lib/data/provider";
import { IX } from "./icons";
import { BookBadge, cx } from "./ui";

const NBA_POS = ["PG", "SG", "SF", "PF", "C"];
const FB_POS = ["QB", "RB", "WR", "TE", "K", "LB", "DL", "DB"];

export default function FiltersPanel({ slate, onClose }: { slate: SlateBase; onClose: () => void }) {
  const { filters: f, setFilters, resetFilters, sport, market, set } = useApp();
  const teamsOnSlate = Array.from(new Set(slate.games.flatMap((g) => [g.awayId, g.homeId]))).map((id) => slate.teams[id]).sort((a, b) => a.abbr.localeCompare(b.abbr));
  const input = "h-9 w-full rounded-lg border border-line bg-panel-2 px-2.5 text-sm outline-none focus:border-line-2";
  const label = "mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted";
  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50" />
      <div className="absolute right-0 top-0 flex h-full w-full max-w-sm flex-col border-l border-line bg-panel" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-semibold">Filters</h2>
          <div className="flex items-center gap-2">
            <button onClick={resetFilters} className="text-xs text-muted hover:text-fg">Reset</button>
            <button onClick={onClose} className="rounded p-1 text-muted hover:bg-panel-2"><IX /></button>
          </div>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={label}>Sport</span>
              <div className={cx(input, "flex items-center text-muted")}>{sport}</div>
            </div>
            <div>
              <span className={label}>Market</span>
              <div className={cx(input, "flex items-center truncate text-muted")}>{market === "all" ? "All" : market}</div>
            </div>
            <label>
              <span className={label}>Team</span>
              <select className={input} value={f.team} onChange={(e) => setFilters({ team: e.target.value })}>
                <option value="">All teams</option>
                {teamsOnSlate.map((t) => <option key={t.id} value={t.id}>{t.abbr} — {t.name}</option>)}
              </select>
            </label>
            <label>
              <span className={label}>Position</span>
              <select className={input} value={f.position} onChange={(e) => setFilters({ position: e.target.value })}>
                <option value="">All</option>
                {(sport === "NBA" ? NBA_POS : FB_POS).map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
          </div>
          <div>
            <span className={label}>Game</span>
            <div className="flex flex-wrap gap-1.5">
              {slate.games.map((g) => {
                const on = useApp.getState().selectedGames.includes(g.id);
                return (
                  <button key={g.id} onClick={() => useApp.getState().toggleGame(g.id)} className={cx("rounded-md border px-2 py-1 text-xs", on ? "border-pos/50 bg-pos/10 text-pos" : "border-line text-muted")}>
                    {slate.teams[g.awayId].abbr} @ {slate.teams[g.homeId].abbr}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label><span className={label}>Line min</span><input className={input} inputMode="decimal" value={f.lineMin} onChange={(e) => setFilters({ lineMin: e.target.value })} /></label>
            <label><span className={label}>Line max</span><input className={input} inputMode="decimal" value={f.lineMax} onChange={(e) => setFilters({ lineMax: e.target.value })} /></label>
            <label><span className={label}>Odds min</span><input className={input} placeholder="-200" value={f.oddsMin} onChange={(e) => setFilters({ oddsMin: e.target.value })} /></label>
            <label><span className={label}>Odds max</span><input className={input} placeholder="+300" value={f.oddsMax} onChange={(e) => setFilters({ oddsMax: e.target.value.replace("+", "") })} /></label>
          </div>
          <div>
            <span className={label}>Minimum hit rate</span>
            <div className="flex items-center gap-2">
              <select className={cx(input, "w-28")} value={f.hitWindow} onChange={(e) => setFilters({ hitWindow: e.target.value as HitWindow })}>
                {(["l5", "l10", "l20", "season", "h2h"] as HitWindow[]).map((w) => <option key={w} value={w}>{w.toUpperCase()}</option>)}
              </select>
              <input type="range" min={0} max={100} step={10} value={f.minHit} onChange={(e) => setFilters({ minHit: +e.target.value })} className="flex-1 accent-green-500" />
              <span className="w-10 text-right text-sm">{f.minHit}%</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label><span className={label}>DVP rank min</span><input className={input} inputMode="numeric" value={f.dvpMin} onChange={(e) => setFilters({ dvpMin: e.target.value })} /></label>
            <label><span className={label}>DVP rank max</span><input className={input} inputMode="numeric" value={f.dvpMax} onChange={(e) => setFilters({ dvpMax: e.target.value })} /></label>
          </div>
          <p className="-mt-2 text-[11px] text-dim">DVP rank: 1 = toughest defense vs. the position, {slate.dvpTeams} = softest.</p>
          <label className="block"><span className={label}>Minimum edge %</span><input className={input} inputMode="decimal" placeholder="e.g. 3" value={f.minEdge} onChange={(e) => setFilters({ minEdge: e.target.value })} /></label>
          <div>
            <span className={label}>Side</span>
            <div className="flex gap-1.5">
              {(["auto", "over", "under"] as const).map((s) => (
                <button key={s} onClick={() => setFilters({ side: s })} className={cx("flex-1 rounded-md border py-1.5 text-xs capitalize", f.side === s ? "border-pos/50 bg-pos/10 text-pos" : "border-line text-muted")}>{s === "auto" ? "Best side" : s}</button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Books (empty = all)</span>
            <div className="flex flex-wrap gap-1.5">
              {BOOKS.map((b) => {
                const on = f.books.includes(b.key);
                return (
                  <button key={b.key} onClick={() => setFilters({ books: on ? f.books.filter((x) => x !== b.key) : [...f.books, b.key] })} className={cx("rounded-md border px-2 py-1 text-xs", on ? "border-pos/50 bg-pos/10 text-pos" : "border-line text-muted")}>
                    <BookBadge book={b.key} size="xs" />
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.includeAlts} onChange={(e) => setFilters({ includeAlts: e.target.checked })} className="accent-green-500" /> Include alternate lines</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.onlyProjected} onChange={(e) => setFilters({ onlyProjected: e.target.checked })} className="accent-green-500" /> Only props with a projection</label>
        </div>
        <div className="border-t border-line p-3">
          <button onClick={() => { onClose(); set({}); }} className="h-10 w-full rounded-lg bg-pos text-sm font-semibold text-on-accent">Show results</button>
        </div>
      </div>
    </div>
  );
}
