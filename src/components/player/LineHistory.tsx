"use client";
import { useEffect, useState } from "react";
import { BOOK_BY_KEY, type Sport } from "@/lib/types";
import { formatOdds, americanToProb } from "@/lib/odds";
import { IX } from "../icons";

export default function LineHistory({ sport, propId, book, onClose }: { sport: Sport; propId: string; book: string; onClose: () => void }) {
  const [data, setData] = useState<{ t: string; over: number | null }[] | null>(null);
  useEffect(() => {
    fetch(`/api/history?sport=${sport}&prop=${encodeURIComponent(propId)}&book=${book}`).then((r) => r.json()).then(setData).catch(() => setData([]));
  }, [sport, propId, book]);
  const pts = (data ?? []).filter((d) => d.over != null) as { t: string; over: number }[];
  const W = 520, H = 200, p = 30;
  // plot in implied-probability space so the +/- odds boundary is continuous
  const ys = pts.map((d) => americanToProb(d.over));
  const lo = Math.min(...ys, 0.5) - 0.02, hi = Math.max(...ys, 0.5) + 0.02;
  const X = (i: number) => p + (i / Math.max(1, pts.length - 1)) * (W - 2 * p);
  const Y = (v: number) => p / 2 + (1 - (v - lo) / (hi - lo)) * (H - p * 1.5);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-xl rounded-xl border border-line bg-panel p-4" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">{BOOK_BY_KEY[book]?.name} — Over price, last 24h</h3>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-panel-2"><IX /></button>
        </div>
        {!data ? <div className="h-48 text-muted">Loading…</div> : pts.length < 2 ? <div className="h-48 text-muted">No history.</div> : (
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H}>
            <polyline fill="none" style={{ stroke: "var(--color-pos)" }} strokeWidth={2} points={pts.map((d, i) => `${X(i)},${Y(americanToProb(d.over))}`).join(" ")} />
            {pts.map((d, i) => (i % 8 === 0 || i === pts.length - 1) && (
              <g key={i}>
                <circle cx={X(i)} cy={Y(americanToProb(d.over))} r={2.5} style={{ fill: "var(--color-pos)" }} />
                <text x={X(i)} y={Y(americanToProb(d.over)) - 6} textAnchor="middle" className="fill-fg text-[10px]">{formatOdds(d.over)}</text>
                <text x={X(i)} y={H - 4} textAnchor="middle" className="fill-dim text-[10.5px]">{new Date(d.t).toLocaleTimeString([], { hour: "numeric" })}</text>
              </g>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
