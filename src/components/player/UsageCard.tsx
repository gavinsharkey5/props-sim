"use client";
import { useState, type ReactNode } from "react";
import { inRedZone, usageAvg, usageOf, type UsageGame, type UsageKind } from "@/lib/usage";
import type { Team } from "@/lib/types";
import GameChart from "./GameChart";
import { TeamLogo, cx } from "../ui";

type Range = "l5" | "l10" | "l20" | "season" | "last" | "h2h";
const COUNT: Partial<Record<Range, number>> = { l5: 5, l10: 10, l20: 20 };
const COPY = { snaps: { count: "Snaps", share: "Snap %", of: "Team Snaps" }, targets: { count: "Targets", share: "Target %", of: "Team Targets" } };
const FULL_SHARE = 0.2; // full green from here up, red at 0 (Gavin's cutoffs)

/** An NFL player's snaps or targets by game, this season and last. `games` is already filtered; `all` sets the season average line. */
export default function UsageCard({ kind, games, all, season, teams, opp, filters, note }: { kind: UsageKind; games: UsageGame[] | null | undefined; all: UsageGame[] | null | undefined; season: number; teams: Record<string, Team>; opp?: Team; filters?: ReactNode; note?: string }) {
  const [range, setRange] = useState<Range>("l10");
  const [share, setShare] = useState(false);
  const [catches, setCatches] = useState(false); // draws his receptions inside each targets bar
  const [red, setRed] = useState(false); // only targets from the 20-yard line in
  const rz = kind === "targets" && red, src = (g: UsageGame[]) => usageOf(rz ? inRedZone(g) : g, kind);
  const copy = COPY[kind], i = share ? 1 : 0;
  const played = src(games ?? []);
  const show = (v: number | null) => (v == null ? "—" : share ? `${Math.round(v * 100)}%` : v.toFixed(1));
  const seasonAvg = usageAvg(src(all ?? []).filter((g) => g.season === season), kind, i);
  const pick = (r: Range) => (r === "season" ? played.filter((g) => g.season === season) : r === "last" ? played.filter((g) => g.season === season - 1) : r === "h2h" ? played.filter((g) => g.oppId === opp?.id) : played.slice(-COUNT[r]!));
  const shown = pick(range), avg = usageAvg(shown, kind, i), scale = share ? 100 : 1;
  const inner = kind === "targets" && !share && catches ? { values: shown.map((g) => g.rec ?? 0), label: "Receptions", notes: shown.map((g) => (g.of === 0 ? { text: "–", heat: null } : { text: `${Math.round(g.targets![1] * 100)}%`, heat: Math.min(g.targets![1] / FULL_SHARE, 1) })) } : undefined;
  const RANGES: [Range, string][] = [["l5", "Last 5"], ["l10", "Last 10"], ["l20", "Last 20"], ["season", "Season"], ["last", "Last Yr"]];
  if (opp) RANGES.push(["h2h", `vs ${opp.abbr}`]);
  return (
    <section aria-label={copy.count} className="min-w-0 rounded-xl bg-panel">
      <div className="relative flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[16px] font-semibold text-strong">{avg != null ? share ? `Avg ${show(avg)} of ${copy.of}` : `Avg ${show(avg)} ${copy.count}${inner ? ` · ${(inner.values.reduce((a, b) => a + b, 0) / shown.length).toFixed(1)} Receptions` : ""}` : copy.count}</h2>
          <p className="mt-0.5 text-[13px] text-muted">{rz && "Red Zone · "}Regular Season{seasonAvg != null && ` · Season Avg ${show(seasonAvg)}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <div role="radiogroup" aria-label="Show" className="flex rounded-lg max-sm:w-full bg-bg p-1">
            {[copy.count, copy.share].map((label, k) => (
              <button key={label} role="radio" aria-checked={share === !!k} onClick={() => setShare(!!k)} className={cx("h-9 whitespace-nowrap rounded-md px-4 max-sm:flex-1 text-[14px] font-semibold", share === !!k ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>{label}</button>
            ))}
          </div>
          {kind === "targets" && (
            <div className="flex gap-2 max-sm:w-full">
              <Check label="Red Zone" title="Only targets from the 20-yard line in" on={red} set={setRed} />
              {!share && <Check label="Receptions" title="Show his catches inside each bar" on={catches} set={setCatches} />}
            </div>
          )}
          {filters}
        </div>
      </div>
      <div className="px-3 pt-3">
        {all ? <GameChart games={shown} values={shown.map((g) => Math.round(g[kind]![i] * scale))} line={(seasonAvg ?? 0) * scale} teams={teams} side="over" matchups={shown.map(() => null)} lineLabel={false} inner={inner} />
          : <div className="flex h-[284px] items-center justify-center text-sm text-muted">{all === null ? `${copy.count} couldn't be loaded. Reload to try again.` : "Loading…"}</div>}
        {note && <p role="status" className="mt-2 px-2 text-[12px] text-dim">{note}</p>}
        {shown.length > 0 && seasonAvg != null && <p className="mt-2 px-2 text-[12px] text-dim">{inner ? "Gray = Targets · Green = Receptions · % = Share" : <>Dashed Line = Season Avg ({show(seasonAvg)}) · Green = Above It</>}</p>}
      </div>
      <div role="radiogroup" aria-label="Games" className={cx("grid gap-1 p-3", opp ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-5")}>
        {RANGES.map(([r, label]) => {
          const g = pick(r), a = usageAvg(g, kind, i);
          return (
            <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cx("min-w-0 rounded-lg px-1 py-2 max-sm:px-0 text-center", range === r ? "bg-panel-2" : "hover:bg-panel-2/60")}>
              <div className={cx("whitespace-nowrap text-[12.5px]", range === r ? "font-semibold text-strong" : "text-muted")}>
                {r === "h2h" && opp ? <span role="img" aria-label={label} title={`vs ${opp.name}, this season and last`} className="inline-flex items-center gap-1 align-top">vs <TeamLogo team={opp} size={18} /></span> : label}
              </div>
              <div className={cx("mt-0.5 text-[16px] font-bold tabular-nums", a == null ? "text-dim" : "text-fg")}>{show(a)}</div>
              <div className="whitespace-nowrap text-[11.5px] tabular-nums text-dim max-sm:text-[11px]">{g.length ? `${g.length} ${g.length === 1 ? "Game" : "Games"}` : "No Games"}</div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Check({ label, title, on, set }: { label: string; title: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <label title={title} className="flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-panel-2 px-3 text-[13px] font-medium text-fg max-sm:flex-1">
      <input type="checkbox" checked={on} onChange={(ev) => set(ev.target.checked)} className="h-4 w-4 accent-[var(--color-pos)]" /> {label}
    </label>
  );
}
