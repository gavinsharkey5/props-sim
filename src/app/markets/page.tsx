"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import { marketsFor } from "@/lib/markets";
import { formatPct } from "@/lib/odds";

export default function MarketsPage() {
  const { sport, set } = useApp();
  const router = useRouter();
  const { evals, loading } = useEvaluated(sport);
  const stats = useMemo(() => marketsFor(sport).map((m) => {
    const list = evals.filter((e) => e.market.key === m.key && !e.prop.alt);
    const edges = list.map((e) => e.bestEdge?.edge).filter((x): x is number => x != null);
    return { m, n: list.length, alts: evals.filter((e) => e.market.key === m.key && e.prop.alt).length, pos: edges.filter((x) => x > 0.03).length, best: edges.length ? Math.max(...edges) : null };
  }), [evals, sport]);
  if (loading) return <div className="p-8 text-muted">Loading…</div>;
  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <h1 className="page-title text-xl font-bold">{sport} markets</h1>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(({ m, n, alts, pos, best }) => (
          <button key={m.key} disabled={!n} onClick={() => { set({ market: m.key }); router.push("/"); }} className="rounded-xl border border-line bg-panel p-3 text-left hover:border-line-2 disabled:opacity-40">
            <div className="font-semibold">{m.label}</div>
            <div className="mt-1 text-xs text-muted">{n} props · {alts} alt lines</div>
            {best != null && <div className="mt-1 text-xs">{pos} with 3%+ edge · best <span className="text-pos">{formatPct(best)}</span></div>}
          </button>
        ))}
      </div>
    </div>
  );
}
