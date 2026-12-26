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
        <div className="flex h-3 overflow-hidden rounded-full bg-line-2">
          <div className="bg-pos" style={{ width: `${at.over * 100}%` }} />
        </div>
        <div className="flex justify-between text-[13px] text-muted">
          <span>Yes <b className="text-strong">{(at.over * 100).toFixed(1)}%</b> · fair {formatOdds(probToAmerican(np.over))}</span>
          <span>No <b className="text-strong">{(at.under * 100).toFixed(1)}%</b> · fair {formatOdds(probToAmerican(np.under))}</span>
        </div>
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
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
        <span>Average <b className="text-strong">{model.mean.toFixed(2)}</b></span>
        <span>Over {fmtLine(line)} <b className="text-strong">{(at.over * 100).toFixed(1)}%</b> · fair {formatOdds(probToAmerican(np.over))}</span>
        <span>Under {fmtLine(line)} <b className="text-strong">{(at.under * 100).toFixed(1)}%</b> · fair {formatOdds(probToAmerican(np.under))}</span>
        {at.push > 0 && <span>Push <b className="text-strong">{(at.push * 100).toFixed(1)}%</b></span>}
      </div>
      <svg width={W} height={H}>
        {data.map((d, i) => {
          const bh = (d.p / max) * (H - pb - 4);
          const cls = d.x === line ? "fill-warn" : d.x > line ? "fill-pos" : "fill-line-2";
          return <rect key={d.x} x={i * bw + 0.5} y={H - pb - bh} width={Math.max(1, bw - 1)} height={bh} className={cls} />;
        })}
        <line x1={x(line)} x2={x(line)} y1={0} y2={H - pb} style={{ stroke: "var(--color-fg)" }} strokeDasharray="4 3" />
        {data.filter((_, i) => i % every === 0).map((d) => (
          <text key={d.x} x={x(d.x)} y={H - 4} textAnchor="middle" className="fill-dim text-[11px]">{d.x}</text>
        ))}
      </svg>
    </div>
  );
}
