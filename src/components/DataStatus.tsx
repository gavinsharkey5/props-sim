"use client";
import { useData } from "@/store/data";
import { isLive, pulledTime } from "@/lib/oddsAge";
import type { Sport } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { InfoTip } from "./plays/common";
import { cx } from "./ui";

/** Shows whether data is live, older ("Updated 8:08 AM", in grey) or mock, and when prices were pulled. Credits and Refresh are in the header (shell/OddsRefresh). */
/** Phones: one short pill ("Live 10:40 PM") that never breaks onto a second line. */
export default function DataStatus({ sport, stacked }: { sport: Sport; stacked?: boolean /* the badge on top of the time, to save width */ }) {
  const odds = useData((s) => s.odds[sport]);
  const meta = odds?.meta;
  const now = useNow();
  const real = meta?.provider === "oddsapi";
  const live = real && isLive(odds!.updatedAt, now);
  const when = odds ? pulledTime(odds.updatedAt, now) : "—";
  const pace = <>about every hour{sport === "NFL" && " on game days"}, every 5 minutes in the last 4 hours before a game, and every 2 minutes in the last hour.{sport === "NFL" && " Between game days they update less often."}</>;

  const pill = (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold", stacked ? "py-0.5 leading-4" : "py-1", live ? "bg-pos/15 text-pos" : real ? "bg-panel-2 text-muted" : "bg-warn/15 text-warn")}>
      <span className={cx("h-1.5 w-1.5 rounded-full", live ? "live-dot bg-pos" : real ? "bg-dim" : "bg-warn")} />
      {live ? <><span>Live<span className="max-sm:hidden"> Odds</span></span><span className="font-medium tabular-nums text-fg sm:hidden">{when}</span></> : real ? <span className="tabular-nums">Updated {when}</span> : "Sample Data"}
    </span>
  );

  return (
    <div className={cx("flex text-[11px]", stacked ? "flex-col items-center gap-0.5" : "flex-wrap items-center gap-2")}>
      {real ? <InfoTip label={live ? "Live Odds" : `Odds updated ${when}`} className="rounded-md!" icon={pill} text={<><b className={cx("font-semibold", live ? "text-pos" : "text-fg")}>{live ? "Live" : "Not Live Right Now"}</b><span className="mt-0.5 block">{live ? "Real prices from the sportsbooks." : `Real prices from the sportsbooks, last updated ${when}. They may have moved since.`} They update {pace}</span></>} /> : pill}
      {real && (
        <>
          {live && <span className={cx("whitespace-nowrap text-muted max-sm:hidden", stacked && "leading-3.5")}>Prices as of {when}</span>}
          {meta?.error && <span className="text-neg">· {meta.error}</span>}
        </>
      )}
    </div>
  );
}
