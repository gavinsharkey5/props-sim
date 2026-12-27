"use client";
import { useState } from "react";
import { useData, refreshNow } from "@/store/data";
import type { Sport } from "@/lib/types";
import { cx } from "./ui";

/** Shows whether data is live or mock, when prices were pulled, credits left, and a Refresh button. */
export default function DataStatus({ sport }: { sport: Sport }) {
  const odds = useData((s) => s.odds[sport]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const meta = odds?.meta;
  const live = meta?.provider === "oddsapi";
  const when = odds ? new Date(odds.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—";

  const onRefresh = async () => {
    setBusy(true);
    setMsg(null);
    const err = await refreshNow(sport);
    setMsg(err);
    setBusy(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px]">
      <span className={cx("inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold", live ? "bg-pos/15 text-pos" : "bg-warn/15 text-warn")}>
        <span className={cx("h-1.5 w-1.5 rounded-full", live ? "bg-pos" : "bg-warn")} />
        {live ? "Live Odds" : "Sample Data"}
      </span>
      {live && (
        <>
          <span className="text-muted"><span className="hidden sm:inline">Prices as of </span>{when}</span>
          {meta?.creditsRemaining != null && <span className="hidden text-dim sm:inline">· {meta.creditsRemaining.toLocaleString()} credits left</span>}
          {meta?.error && <span className="text-neg">· {meta.error}</span>}
          <button onClick={onRefresh} disabled={busy} className="rounded-md border border-line px-2 py-1 text-muted hover:text-fg disabled:opacity-50" title="Re-pull every book now (spends credits; once per 5 min)">
            {busy ? "Refreshing…" : <>↻ Refresh<span className="hidden sm:inline"> now</span></>}
          </button>
          {msg && <span className="text-warn">{msg}</span>}
        </>
      )}
    </div>
  );
}
