"use client";
import Link from "next/link";
import { useMemo } from "react";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import DataStatus from "@/components/DataStatus";
import PropTable from "@/components/PropTable";
import { SportTitleLogo } from "@/components/shell/nav";

export default function WatchlistPage() {
  const sport = useApp((s) => s.sport);
  const watchlist = useApp((s) => s.watchlist);
  const { slate, evals, loading } = useEvaluated(sport);
  const rows = useMemo(() => evals.filter((e) => !e.prop.alt && watchlist.includes(e.watchKey)), [evals, watchlist]);
  if (loading || !slate) return <div className="p-8 text-muted">Loading…</div>;
  return (
    <div className="mx-auto max-w-[1400px] space-y-5 pb-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport={sport} /> Watchlist</h1>
          <p className="mt-1 text-[14px] text-muted">{rows.length} starred {rows.length === 1 ? "prop" : "props"}</p>
        </div>
        <DataStatus sport={sport} />
      </div>
      {rows.length ? <PropTable rows={rows} dvpTeams={slate.dvpTeams} /> : (
        <div className="rounded-xl bg-panel p-10 text-center">
          <p className="mb-1 font-medium">No {sport} props on your watchlist</p>
          <p className="text-sm text-muted">Click the ☆ beside a prop on <Link href="/props" className="font-semibold text-fg underline underline-offset-2">Props</Link> to follow it here.</p>
        </div>
      )}
    </div>
  );
}
