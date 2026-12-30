"use client";
import { useState, type ReactNode } from "react";
import { avgMinutes, minutesGames } from "@/lib/minutes";
import type { GameLog, Team } from "@/lib/types";
import GameChart from "./GameChart";
import { TeamLogo, cx } from "../ui";

type Range = "l5" | "l10" | "l20" | "l30" | "season" | "h2h";
const COUNT: Partial<Record<Range, number>> = { l5: 5, l10: 10, l20: 20, l30: 30 };

/** Minutes played, this season only. `games` is already filtered (home or away, teammates); `allGames` sets the season average line. */
export default function MinutesCard({ games, allGames, season, teams, opp, projected, filters, note }: { games: GameLog[]; allGames: GameLog[]; season: number; teams: Record<string, Team>; opp?: Team; projected?: number; filters?: ReactNode; note?: string }) {
  const [range, setRange] = useState<Range>("l10");
  const played = minutesGames(games, season);
  const seasonAvg = avgMinutes(minutesGames(allGames, season));
  const pick = (r: Range) => (r === "season" ? played : r === "h2h" ? played.filter((g) => g.oppId === opp?.id) : played.slice(-COUNT[r]!));
  const shown = pick(range), avg = avgMinutes(shown);
  const RANGES: [Range, string][] = [["l5", "Last 5"], ["l10", "Last 10"], ["l20", "Last 20"], ["l30", "Last 30"], ["season", "Season"]];
  if (opp) RANGES.push(["h2h", `vs ${opp.abbr}`]);
  return (
    <section aria-label="Minutes Played" className="min-w-0 rounded-xl bg-panel">
      <div className="relative flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[16px] font-semibold text-strong">{avg != null ? `Avg ${avg.toFixed(1)} Minutes` : "Minutes"}</h2>
          <p className="mt-0.5 text-[13px] text-muted">This Season{seasonAvg != null && ` · Season Avg ${seasonAvg.toFixed(1)}`}{projected != null && ` · Projected ${projected.toFixed(1)}`}</p>
        </div>
        {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
      </div>
      <div className="px-3 pt-3">
        <GameChart games={shown} values={shown.map((g) => g.minutes!)} line={seasonAvg ?? 0} teams={teams} side="over" matchups={shown.map(() => null)} lineLabel={false} />
        {note && <p role="status" className="mt-2 px-2 text-[12px] text-dim">{note}</p>}
        {shown.length > 0 && <p className="mt-2 px-2 text-[12px] text-dim">Dashed Line = Season Avg{seasonAvg != null && ` (${seasonAvg.toFixed(1)})`} · Green = Above It</p>}
      </div>
      <div role="radiogroup" aria-label="Games" className={cx("grid gap-1 p-3", opp ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-5")}>
        {RANGES.map(([r, label]) => {
          const g = pick(r), a = avgMinutes(g);
          return (
            <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cx("min-w-0 rounded-lg px-1 py-2 max-sm:px-0 text-center", range === r ? "bg-panel-2" : "hover:bg-panel-2/60")}>
              <div className={cx("whitespace-nowrap text-[12.5px]", range === r ? "font-semibold text-strong" : "text-muted")}>
                {r === "h2h" && opp ? <span role="img" aria-label={label} title={`vs ${opp.name}, this season`} className="inline-flex items-center gap-1 align-top">vs <TeamLogo team={opp} size={18} /></span> : label}
              </div>
              <div className={cx("mt-0.5 text-[16px] font-bold tabular-nums", a == null ? "text-dim" : "text-fg")}>{a != null ? a.toFixed(1) : "—"}</div>
              <div className="whitespace-nowrap text-[11.5px] tabular-nums text-dim max-sm:text-[11px]">{g.length ? `${g.length} ${g.length === 1 ? "Game" : "Games"}` : "No Games"}</div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
