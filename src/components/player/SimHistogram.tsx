"use client";
import type { PropModel } from "@/lib/sim";
import { noPushProbs } from "@/lib/sim";
import { formatOdds, probToAmerican } from "@/lib/odds";
import { fmtLine } from "../ui";
import { useWidth } from "@/lib/useWidth";

export default function SimHistogram({ model, line, binary }: { model: PropModel; line: number; binary?: boolean }) {
  const [ref, cw] = useWidth<HTMLDivElement>();
  const at = model.at(line);
  const np = noPushProbs(at);
  if (binary) {
    return (
      <div className="space-y-2">
        <div className="flex h-8 overflow-hidden rounded-lg text-xs font-semibold">
          <div className="flex items-center justify-center bg-pos/70 text-on-accent" style={{ width: `${Math.max(8, at.over * 100)}%` }}>Yes {(at.over * 100).toFixed(1)}%</div>
          <div className="flex flex-1 items-center justify-center bg-neg/60">No {(at.under * 100).toFixed(1)}%</div>
        </div>
        <div className="text-xs text-muted">Fair: Yes {formatOdds(probToAmerican(np.over))} · No {formatOdds(probToAmerican(np.under))}</div>
      </div>
    );
  }
  const h = model.hist();
  let lo = 0, hi = h.length - 1;
  while (lo < hi && h[lo].p < 0.002) lo++;
  while (hi > lo && h[hi].p < 0.002) hi--;
  const data = h.slice(lo, hi + 1);
  const max = Math.max(...data.map((d) => d.p));
  const W = cw, H = 150, pb = 18;
  const bw = W / data.length;
  const x = (v: number) => ((v - data[0].x + 0.5) / data.length) * W;
  const every = Math.max(1, Math.ceil(data.length / 12));
  return (
    <div ref={ref}>
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        <span>Mean <b>{model.mean.toFixed(2)}</b></span>
        <span className="text-pos">P(Over {fmtLine(line)}) <b>{(at.over * 100).toFixed(1)}%</b></span>
        <span className="text-neg">P(Under) <b>{(at.under * 100).toFixed(1)}%</b></span>
        {at.push > 0 && <span className="text-warn">Push <b>{(at.push * 100).toFixed(1)}%</b></span>}
        <span className="text-muted">Fair O {formatOdds(probToAmerican(np.over))} / U {formatOdds(probToAmerican(np.under))}</span>
      </div>
      <svg width={W} height={H}>
        {data.map((d, i) => {
          const bh = (d.p / max) * (H - pb - 4);
          const cls = d.x === line ? "fill-warn" : d.x > line ? "fill-pos" : "fill-neg";
          return <rect key={d.x} x={i * bw + 0.5} y={H - pb - bh} width={Math.max(1, bw - 1)} height={bh} className={cls} opacity={0.75} />;
        })}
        <line x1={x(line)} x2={x(line)} y1={0} y2={H - pb} style={{ stroke: "var(--color-fg)" }} strokeDasharray="4 3" />
        {data.filter((_, i) => i % every === 0).map((d) => (
          <text key={d.x} x={x(d.x)} y={H - 4} textAnchor="middle" className="fill-dim text-[10px]">{d.x}</text>
        ))}
      </svg>
    </div>
  );
}
