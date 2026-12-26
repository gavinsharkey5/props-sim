"use client";
import Link from "next/link";
import { useMemo } from "react";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import PropTable from "@/components/PropTable";

export default function WatchlistPage() {
  const sport = useApp((s) => s.sport);
  const watchlist = useApp((s) => s.watchlist);
  const { slate, evals, loading } = useEvaluated(sport);
  const rows = useMemo(() => evals.filter((e) => !e.prop.alt && watchlist.includes(e.watchKey)), [evals, watchlist]);
  if (loading || !slate) return <div className="p-8 text-muted">Loading…</div>;
  return (
    <div className="space-y-3">
      <h1 className="page-title text-xl font-bold">Watchlist <span className="text-sm font-normal text-muted">{sport}</span></h1>
      {rows.length ? <PropTable rows={rows} dvpTeams={slate.dvpTeams} /> : (
        <div className="rounded-xl border border-dashed border-line-2 bg-panel p-8 text-center">
          <p className="mb-1 font-medium">No {sport} props on your watchlist</p>
          <p className="text-sm text-muted">Click the ☆ beside a prop on <Link href="/props" className="font-semibold text-pos hover:underline">Props</Link> to follow it here.</p>
        </div>
      )}
    </div>
  );
}
