"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { localDay } from "@/lib/archive/client";
import { agoText, uploadInfo } from "@/lib/autoUpload";
import { useNow } from "@/lib/useNow";
import { useAccess } from "@/store/access";
import { useApp } from "@/store/app";
import FitRow from "./FitRow";
import { cx } from "./ui";

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
/** Pages that use projections. Projections itself has the longer version below. */
const PAGES = ["/", "/cards", "/ladders", "/td", "/parlays", "/compare", "/odds", "/props", "/lineups", "/watchlist", "/paper"];

function useUploadInfo() {
  const sport = useApp((s) => s.sport);
  const sets = useApp((s) => s.projectionSets);
  const active = useApp((s) => s.activeSet[sport]);
  const owner = useAccess((s) => s.owner);
  const now = useNow();
  const today = localDay(new Date(now));
  const info = uploadInfo(sets, active, sport, (iso) => localDay(iso) === today);
  // only the owner's NBA files upload themselves, so nobody else is told to wait for one
  return { ...info, sport, now, expected: owner && sport === "NBA" };
}

/** One line under the header: when the projections in use went up, and whether that was automatic. */
export default function UploadStatusLine() {
  const path = usePathname();
  const { using, auto, sport, now, expected } = useUploadInfo();
  if (!(PAGES.includes(path) || path.startsWith("/player/")) || (!using && !auto.length && !expected)) return null;
  const good = !!using?.auto;
  return (
    <Link href="/projections" title="See today's projection files" className={cx("mb-3 block overflow-hidden rounded-lg px-3 py-2 text-[13px] hover:brightness-110", good ? "bg-pos/15" : "bg-panel")}>
      <FitRow className="items-center gap-x-2 whitespace-nowrap">
        <span aria-hidden className={cx("h-2 w-2 shrink-0 rounded-full", good ? "bg-pos" : using ? "bg-muted" : "bg-warn")} />
        {using ? (
          <>
            <span className="text-fg">{sport} projections {good ? "updated automatically" : using.blend ? "blended" : "uploaded"} at <b className="font-semibold text-strong">{clock(using.at)}</b></span>
            <span className={cx("text-muted", !good && auto[0] && "max-sm:hidden")}>{agoText(using.at, now)}</span>
            {!good && auto[0] && <span className="text-muted">· Last automatic {clock(auto[0])}</span>}
          </>
        ) : auto[0] ? (
          <span className="text-fg">Automatic {sport} file from <b className="font-semibold text-strong">{clock(auto[0])}</b> is not in use</span>
        ) : (
          <span className="text-fg">No automatic {sport} update yet today</span>
        )}
      </FitRow>
    </Link>
  );
}

/** Projections page: today's automatic uploads, each with its time. */
export function AutoUploads() {
  const { auto, sport, now, expected } = useUploadInfo();
  if (!auto.length && !expected) return null;
  return (
    <section className={cx("mt-5 rounded-xl p-5", auto.length ? "bg-pos/15" : "bg-panel")}>
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-strong">Automatic {sport} Updates</h2>
      {auto.length ? (
        <>
          <p className="mt-1 text-[14px] text-fg">Last one at <b className="font-semibold text-strong">{clock(auto[0])}</b>, {agoText(auto[0], now)}. {auto.length} today.</p>
          <ul aria-label="Times today" className="mt-3 flex flex-wrap gap-2">{auto.map((at) => <li key={at} className="rounded-md bg-bg px-2.5 py-1 text-[13px] font-semibold tabular-nums text-fg">{clock(at)}</li>)}</ul>
        </>
      ) : <p className="mt-1 text-[14px] text-fg">None yet today. They start before the first game and repeat when lineups or injuries change.</p>}
    </section>
  );
}

export function AutoTag() {
  return <span className="ml-2 inline-block rounded bg-pos/15 px-1.5 text-[11px] font-semibold leading-[18px] text-pos">Automatic</span>;
}
