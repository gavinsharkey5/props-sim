"use client";
import type { GameLog, Team } from "@/lib/types";
import { fmtLine } from "../ui";
import { useWidth } from "@/lib/useWidth";

export default function GameChart({ games, values, line, teams, side }: { games: GameLog[]; values: number[]; line: number; teams: Record<string, Team>; side: "over" | "under" }) {
  const [ref, cw] = useWidth<HTMLDivElement>();
  const n = values.length;
  const H = 220, padB = 34, padT = 16;
  const max = Math.max(line * 1.35, ...values, 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const W = Math.max(cw, n * 34);
  const bw = Math.min(30, (W / Math.max(n, 1)) * 0.65);
  if (!n) return <div ref={ref} className="flex h-56 items-center justify-center text-sm text-muted">No games match these filters.</div>;
  return (
    <div ref={ref} className="overflow-x-auto">
      <svg width={W} height={H}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="#222630" />
        ))}
        {values.map((v, i) => {
          const cx = (i + 0.5) * (W / n);
          const hit = side === "over" ? v > line : v < line;
          const g = games[i];
          const opp = teams[g.oppId];
          return (
            <g key={i}>
              <rect x={cx - bw / 2} y={y(v)} width={bw} height={Math.max(2, y(0) - y(v))} rx={3} className={hit ? "fill-pos" : "fill-neg"} opacity={0.88} />
              <text x={cx} y={y(v) - 4} textAnchor="middle" className="fill-fg text-[11px] font-semibold">{fmtLine(v)}</text>
              <text x={cx} y={H - padB + 14} textAnchor="middle" className="fill-muted text-[9px]">{g.home ? "" : "@"}{opp?.abbr ?? "?"}</text>
              <text x={cx} y={H - padB + 26} textAnchor="middle" className="fill-dim text-[8px]">{g.date.slice(5).replace("-", "/")}</text>
            </g>
          );
        })}
        <line x1={0} x2={W} y1={y(line)} y2={y(line)} stroke="#e8eaee" strokeDasharray="5 4" strokeOpacity={0.8} />
        <text x={W - 4} y={y(line) - 4} textAnchor="end" className="fill-fg text-[10px]">{fmtLine(line)}</text>
      </svg>
    </div>
  );
}
