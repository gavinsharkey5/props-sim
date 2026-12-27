"use client";
import type { GameLog, Team } from "@/lib/types";
import { fmtLine } from "../ui";
import { useWidth } from "@/lib/useWidth";

/** One bar per game; fits the card width (labels thin out when there are many games). */
export default function GameChart({ games, values, line, teams, side, unit }: { games: GameLog[]; values: number[]; line: number; teams: Record<string, Team>; side: "over" | "under"; unit: "min" | "snaps" }) {
  const [ref, cw] = useWidth<HTMLDivElement>();
  const n = values.length;
  const H = 260, padB = 42, padT = 20;
  const max = Math.max(line * 1.35, ...values, 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const W = Math.max(cw, n * 9);
  const per = W / Math.max(n, 1);
  const bw = Math.min(56, per * (n > 12 ? 0.7 : 0.55));
  const showVals = per >= 20;
  const labelEvery = Math.max(1, Math.ceil(36 / per));
  if (!n) return <div ref={ref} className="flex h-[260px] items-center justify-center text-sm text-muted">No games match these filters.</div>;
  return (
    <div ref={ref} className="overflow-x-auto">
      <svg width={W} height={H}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} style={{ stroke: "var(--color-line)" }} />
        ))}
        {values.map((v, i) => {
          const cx = (i + 0.5) * per;
          const hit = side === "over" ? v > line : v < line;
          const g = games[i];
          const opp = teams[g.oppId];
          const newSeason = i > 0 && games[i - 1].season !== g.season;
          return (
            <g key={i}>
              {newSeason && <line x1={i * per} x2={i * per} y1={padT - 6} y2={H - padB} style={{ stroke: "var(--color-dim)" }} strokeDasharray="2 3" />}
              <rect x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(2, y(0) - y(v))} rx={per >= 14 ? 3 : 1.5} className={hit ? "fill-pos" : "fill-line-2"}>
                <title>{`${g.date} ${g.home ? "vs" : "@"} ${opp?.abbr ?? "?"}: ${fmtLine(v)}${g.minutes != null ? ` (${g.minutes} ${unit})` : ""}`}</title>
              </rect>
              {showVals && <text x={cx} y={y(v) - 4} textAnchor="middle" className="fill-fg text-[12px] font-medium">{fmtLine(v)}</text>}
              {i % labelEvery === 0 && (
                <>
                  <text x={cx} y={H - padB + 16} textAnchor="middle" className="fill-muted text-[11px] font-medium">{g.home ? "" : "@"}{opp?.abbr ?? "?"}</text>
                  <text x={cx} y={H - padB + 31} textAnchor="middle" className="fill-dim text-[11px]">{g.date.slice(5).replace("-", "/")}</text>
                </>
              )}
            </g>
          );
        })}
        <line x1={0} x2={W} y1={y(line)} y2={y(line)} style={{ stroke: "var(--color-fg)" }} strokeDasharray="5 4" strokeOpacity={0.8} />
        <text x={W - 4} y={y(line) - 4} textAnchor="end" className="fill-fg text-[11px] font-medium">{fmtLine(line)}</text>
      </svg>
    </div>
  );
}
