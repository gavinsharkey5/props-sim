"use client";
import { useData } from "@/store/data";
import type { Sport } from "@/lib/types";
import { InfoTip } from "./plays/common";
import { cx } from "./ui";

/** Shows whether data is live or mock, and when prices were pulled. Credits and Refresh are in the header (shell/OddsRefresh). */
/** Phones: one short pill ("Live 10:40 PM") that never breaks onto a second line. */
export default function DataStatus({ sport, stacked }: { sport: Sport; stacked?: boolean /* the badge on top of the time, to save width */ }) {
  const odds = useData((s) => s.odds[sport]);
  const meta = odds?.meta;
  const live = meta?.provider === "oddsapi";
  const when = odds ? new Date(odds.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—";

  const pill = (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold", stacked ? "py-0.5 leading-4" : "py-1", live ? "bg-pos/15 text-pos" : "bg-warn/15 text-warn")}>
      <span className={cx("h-1.5 w-1.5 rounded-full", live ? "live-dot bg-pos" : "bg-warn")} />
      {live ? <><span>Live<span className="max-sm:hidden"> Odds</span></span><span className="font-medium tabular-nums text-fg sm:hidden">{when}</span></> : "Sample Data"}
    </span>
  );

  return (
    <div className={cx("flex text-[11px]", stacked ? "flex-col items-center gap-0.5" : "flex-wrap items-center gap-2")}>
      {live ? <InfoTip label="Live Odds" className="rounded-md!" icon={pill} text={<><b className="font-semibold text-pos">Live</b><span className="mt-0.5 block">Real prices from the sportsbooks. They update about every hour{sport === "NFL" && " on game days"}, every 5 minutes in the last 4 hours before a game, and every 2 minutes in the last hour.</span></>} /> : pill}
      {live && (
        <>
          <span className={cx("whitespace-nowrap text-muted max-sm:hidden", stacked && "leading-3.5")}>Prices as of {when}</span>
          {meta?.error && <span className="text-neg">· {meta.error}</span>}
        </>
      )}
    </div>
  );
}
