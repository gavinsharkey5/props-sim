"use client";
export default function MiniChart({ values, line, width = 96, height = 30, plain }: { plain?: boolean /* one color, no wins and misses */; values: { v: number; hit: boolean }[]; line: number; width?: number; height?: number }) {
  const w = width, h = height, n = 10;
  const max = Math.max(line * 1.4, ...values.map((x) => x.v), 1);
  const bw = w / n - 2;
  const ly = h - (line / max) * h;
  return (
    <svg width={w} height={h} className="overflow-visible">
      {values.map((x, i) => {
        const bh = Math.max(2, (x.v / max) * h);
        return <rect key={i} x={i * (w / n) + (n - values.length) * (w / n)} y={h - bh} width={bw} height={bh} rx={1.5} className={plain ? "fill-muted" : x.hit ? "fill-pos" : "fill-dim"} opacity={plain ? 0.7 : x.hit ? 0.9 : 0.55} />;
      })}
      <line x1={0} x2={w} y1={ly} y2={ly} style={{ stroke: "var(--color-fg)" }} strokeOpacity={0.5} strokeDasharray="2 2" />
    </svg>
  );
}
