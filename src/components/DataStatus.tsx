"use client";
import { useData } from "@/store/data";
import type { Sport } from "@/lib/types";
import { cx } from "./ui";

/** Shows whether data is live or mock, and when prices were pulled. Credits and Refresh are in the header (shell/OddsRefresh). */
/** Phones: one short pill ("Live 10:40 PM") that never breaks onto a second line. */
export default function DataStatus({ sport }: { sport: Sport }) {
  const odds = useData((s) => s.odds[sport]);
  const meta = odds?.meta;
  const live = meta?.provider === "oddsapi";
  const when = odds ? new Date(odds.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—";

  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px]">
      <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 font-semibold", live ? "bg-pos/15 text-pos" : "bg-warn/15 text-warn")}>
        <span className={cx("h-1.5 w-1.5 rounded-full", live ? "bg-pos" : "bg-warn")} />
        {live ? <>Live<span className="max-sm:hidden"> Odds</span><span className="font-medium tabular-nums text-fg sm:hidden">{when}</span></> : "Sample Data"}
      </span>
      {live && (
        <>
          <span className="whitespace-nowrap text-muted max-sm:hidden">Prices as of {when}</span>
          {meta?.error && <span className="text-neg">· {meta.error}</span>}
        </>
      )}
    </div>
  );
}
