"use client";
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
      {rows.length ? <PropTable rows={rows} dvpTeams={slate.dvpTeams} /> : <p className="text-muted">Star a prop to add it here.</p>}
    </div>
  );
}
