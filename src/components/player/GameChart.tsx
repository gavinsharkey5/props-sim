"use client";
import { useEffect } from "react";
import type { GameLog, Sport, Team } from "@/lib/types";
import { espnGameHref } from "@/lib/espnGame";
import { TeamLogo, cx as cls, favorTint, fmtLine } from "../ui";
import { useWidth } from "@/lib/useWidth";

/** How that opponent defends the position, for this bet: favor 0 = hardest, 1 = easiest. Null when there's no rank. */
export type Matchup = { favor: number; note: string } | null;

/** A part of each bar drawn inside it, and a note under it, colored from red (heat 0) through yellow to green (1). A game with no note gets a plain bar. `hits`: which parts are green, when not all are. */
export interface Inner { values: number[]; label: string; hits?: boolean[]; notes: ({ text: string; heat: number | null } | null)[] }

/** One bar per game with the opponent's logo and date under it, which open the game on ESPN; long ranges scroll sideways, starting at the newest game. */
export default function GameChart({ games, values, line, teams, side, unit, matchups, years, lineLabel = true, inner, short }: { games: GameLog[]; values: number[]; line: number; teams: Record<string, Team>; side: "over" | "under"; unit?: "min" | "snaps"; matchups: Matchup[]; years?: boolean; lineLabel?: boolean; inner?: Inner; short?: boolean /* less tall on phones */ }) {
  const [ref, cw, el] = useWidth<HTMLDivElement>();
  const n = values.length;
  const H = short && window.innerWidth < 640 ? 184 : 224, padB = inner ? 28 : 6, padT = 20;
  const max = Math.max(line * 1.35, ...values, 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const W = Math.max(cw, n * (inner ? 32 : 18));
  const per = W / Math.max(n, 1);
  const bw = Math.min(56, per * (inner?.hits && per < 60 ? 0.78 : n > 12 ? 0.7 : 0.55)); // wider for yards, which can have 3 digits inside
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
          const note = inner?.notes[i], part = note ? inner!.values[i] : 0, top = y(part), tall = y(0) - top;
          const hit = inner?.hits ? inner.hits[i] : side === "over" ? v > line : v < line;
          const g = games[i];
          const newSeason = i > 0 && games[i - 1].season !== g.season;
          return (
            <g key={i}>
              {newSeason && <line x1={i * per} x2={i * per} y1={padT - 6} y2={H - padB} style={{ stroke: "var(--color-dim)" }} strokeDasharray="2 3" />}
              <rect x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(2, y(0) - y(v))} rx={per >= 14 ? 3 : 1.5} className={hit && !note ? "fill-pos" : "fill-dim"} fillOpacity={note ? 0.35 : undefined}>
                <title>{`${about(i)}: ${fmtLine(v)}${unit && g.minutes != null ? ` (${g.minutes} ${unit})` : ""}${note ? ` · ${inner!.values[i]} ${inner!.label} · ${note.text}` : ""}`}</title>
              </rect>
              {part > 0 && <g className="pointer-events-none">
                <rect x={cx - bw / 2} y={top} width={bw} height={tall} rx={3} className={inner!.hits && !hit ? "fill-dim" : "fill-pos"} />
                {tall >= 14 ? <text x={cx} y={top + 13} textAnchor="middle" className={cls("font-bold", inner!.hits && !hit ? "fill-panel" : "fill-black")} style={{ fontSize: Math.min(11.5, (bw - 2) / (String(part).length * 0.62)) }}>{part}</text>
                  : top - y(v) >= 16 && <text x={cx} y={top - 3} textAnchor="middle" className="fill-fg text-[11.5px] font-bold">{part}</text>}
              </g>}
              {note && <Tag x={cx} y={H - 23} max={per - 2} {...note} />}
              {showVals && <text x={cx} y={y(v) - 4} textAnchor="middle" className="fill-fg text-[12px] font-medium">{fmtLine(v)}</text>}
            </g>
          );
        })}
        {/* left out with an inner bar: it would cut through the numbers */}
        {!inner && <line x1={0} x2={W} y1={y(line)} y2={y(line)} style={{ stroke: "var(--color-fg)" }} strokeDasharray="5 4" strokeOpacity={0.8} />}
        {lineLabel && !inner && <text x={W - 4} y={y(line) - 4} textAnchor="end" className="fill-fg text-[11px] font-medium">{fmtLine(line)}</text>}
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

const YELLOW = "#eab308"; // --color-warn is brown in Daylight

/** A note under a bar, on a red, yellow or green background (none when heat is null). The text shrinks when the bars are close together. */
function Tag({ x, y, max, text, heat }: { x: number; y: number; max: number; text: string; heat: number | null }) {
  const w = Math.min(max, text.length * 9 + 11), size = Math.min(14, (w - 4) / (text.length * 0.71));
  const [from, to, t] = (heat ?? 0) < 0.5 ? ["var(--color-neg)", YELLOW, (heat ?? 0) * 2] : [YELLOW, "var(--color-pos)", (heat ?? 0) * 2 - 1];
  const fill = heat == null ? "var(--color-panel)" : `color-mix(in srgb, color-mix(in srgb, ${to} ${Math.round(t * 100)}%, ${from}) 55%, var(--color-panel))`;
  return (
    <g className="pointer-events-none">
      <rect x={x - w / 2} y={y} width={w} height={20} rx={5} style={{ fill }} />
      <text x={x} y={y + 10 + size * 0.36} textAnchor="middle" className="fill-fg font-bold tabular-nums" style={{ fontSize: size }}>{text}</text>
    </g>
  );
}
