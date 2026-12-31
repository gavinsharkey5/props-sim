"use client";
import { useEffect } from "react";
import type { GameLog, Sport, Team } from "@/lib/types";
import { espnGameHref } from "@/lib/espnGame";
import { TeamLogo, cx as cls, favorTint, fmtLine } from "../ui";
import { useWidth } from "@/lib/useWidth";

/** How that opponent defends the position, for this bet: favor 0 = hardest, 1 = easiest. Null when there's no rank. */
export type Matchup = { favor: number; note: string } | null;

/** One bar per game with the opponent's logo and date under it, which open the game on ESPN; long ranges scroll sideways, starting at the newest game. */
export default function GameChart({ games, values, line, teams, side, unit, matchups, years, lineLabel = true, inner }: { games: GameLog[]; values: number[]; line: number; teams: Record<string, Team>; side: "over" | "under"; unit?: "min" | "snaps"; matchups: Matchup[]; years?: boolean; lineLabel?: boolean; inner?: { values: number[]; label: string; tops: string[] } /* a part of each bar drawn inside it, and a note above it */ }) {
  const [ref, cw, el] = useWidth<HTMLDivElement>();
  const n = values.length;
  const H = 224, padB = 6, padT = inner ? 34 : 20;
  const max = Math.max(line * 1.35, ...values, 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const W = Math.max(cw, n * (inner ? 32 : 18));
  const per = W / Math.max(n, 1);
  const bw = Math.min(56, per * (n > 12 ? 0.7 : 0.55));
  const showVals = per >= 20;
  const logo = Math.min(26, Math.floor(per) - 2);
  const labelEvery = Math.max(1, Math.ceil((years ? 68 : 42) / per));
  const shown = `${games[0]?.date} ${games[n - 1]?.date} ${n}`; // so a data refresh doesn't undo your scrolling
  useEffect(() => {
    if (el) el.scrollLeft = el.scrollWidth;
  }, [el, W, shown]);
  if (!n) return <div ref={ref} className="flex h-[284px] items-center justify-center text-sm text-muted">No games match these filters.</div>;
  const about = (i: number) => `${games[i].date} ${games[i].home ? "vs" : "@"} ${teams[games[i].oppId]?.name ?? "?"}${matchups[i] ? ` · ${matchups[i].note}` : ""}`;
  return (
    <div ref={ref} className="overflow-x-auto">
      <div className="relative" style={{ width: W }}>
      {/* matchup color behind each game */}
      <div aria-hidden className="absolute inset-0 flex">
        {games.map((_, i) => <div key={i} className="shrink-0 px-px" style={{ width: per }}>{matchups[i] && <div className={cls("h-full rounded-md", favorTint(matchups[i].favor))} />}</div>)}
      </div>
      <svg width={W} height={H} className="relative block">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} style={{ stroke: "var(--color-line)" }} />
        ))}
        {values.map((v, i) => {
          const cx = (i + 0.5) * per;
          const hit = side === "over" ? v > line : v < line;
          const g = games[i];
          const newSeason = i > 0 && games[i - 1].season !== g.season;
          return (
            <g key={i}>
              {newSeason && <line x1={i * per} x2={i * per} y1={padT - 6} y2={H - padB} style={{ stroke: "var(--color-dim)" }} strokeDasharray="2 3" />}
              <rect x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(2, y(0) - y(v))} rx={per >= 14 ? 3 : 1.5} className={hit && !inner ? "fill-pos" : "fill-dim"} fillOpacity={inner ? 0.35 : undefined}>
                <title>{`${about(i)}: ${fmtLine(v)}${unit && g.minutes != null ? ` (${g.minutes} ${unit})` : ""}${inner ? ` · ${inner.values[i]} ${inner.label} · ${inner.tops[i]}` : ""}`}</title>
              </rect>
              {inner && inner.values[i] > 0 && <g className="pointer-events-none">
                <rect x={cx - bw / 2} y={y(inner.values[i])} width={bw} height={y(0) - y(inner.values[i])} rx={3} className="fill-pos" />
                {y(0) - y(inner.values[i]) >= 10 && <text x={cx} y={y(inner.values[i]) + Math.min(13, y(0) - y(inner.values[i]) - 1.5)} textAnchor="middle" className="fill-black text-[11.5px] font-bold">{inner.values[i]}</text>}
              </g>}
              {inner && <text x={cx} y={y(v) - 18} textAnchor="middle" className="fill-muted text-[11px] font-medium">{inner.tops[i]}</text>}
              {showVals && <text x={cx} y={y(v) - 4} textAnchor="middle" className="fill-fg text-[12px] font-medium">{fmtLine(v)}</text>}
            </g>
          );
        })}
        {/* left out with an inner bar: it would cut through the numbers */}
        {!inner && <line x1={0} x2={W} y1={y(line)} y2={y(line)} style={{ stroke: "var(--color-fg)" }} strokeDasharray="5 4" strokeOpacity={0.8} />}
        {lineLabel && <text x={W - 4} y={y(line) - 4} textAnchor="end" className="fill-fg text-[11px] font-medium">{fmtLine(line)}</text>}
      </svg>
      <div className="relative flex h-[60px] text-center text-[11px] leading-4" style={{ width: W }}>
        {games.map((g, i) => {
          const opp = teams[g.oppId];
          return (
            <a key={i} href={espnGameHref(g.oppId.split("-")[0] as Sport, g.date, g.oppId)} target="_blank" rel="noopener noreferrer" className="group flex shrink-0 flex-col items-center" style={{ width: per }} title={`${about(i)} · Open on ESPN`}>
              <span role="img" aria-label={`${g.home ? "vs" : "at"} ${opp?.name ?? "unknown opponent"}${matchups[i] ? `, ${matchups[i].note}` : ""}, ${g.date}, open on ESPN`} className="flex h-[26px] items-center text-muted">{opp ? <TeamLogo team={opp} size={logo} /> : "?"}</span>
              <span aria-hidden className="font-medium text-muted sm:hidden">{g.home ? "H" : "A"}</span>
              <span aria-hidden className="font-medium text-muted max-sm:hidden">{g.home ? "vs" : "@"}</span>
              {i % labelEvery === 0 && (per >= (years ? 48 : 34) || i < n - 1) && <span className={cls("whitespace-nowrap text-dim group-hover:text-fg group-hover:underline", years && i === 0 && per < 48 && "self-start")}>{g.date.slice(5).replace("-", "/")}{years && `/${g.date.slice(2, 4)}`}</span>}
            </a>
          );
        })}
      </div>
      </div>
    </div>
  );
}
