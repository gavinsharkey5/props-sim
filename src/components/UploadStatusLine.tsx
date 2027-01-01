"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { localDay } from "@/lib/archive/client";
import { agoText, uploadInfo } from "@/lib/autoUpload";
import { useNow } from "@/lib/useNow";
import { useAccess } from "@/store/access";
import { useApp } from "@/store/app";
import FitRow from "./FitRow";
import { IChevron, IChevronDown, IUpload } from "./icons";
import { Changes, changeText, useUploadChanges } from "./UploadChanges";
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

/** One line under the header: when the projections in use went up, whether that was automatic, and what they changed. */
export default function UploadStatusLine() {
  const path = usePathname();
  const { using, auto, sport, now, expected } = useUploadInfo();
  const activeId = useApp((s) => s.activeSet[sport]);
  const changes = useUploadChanges(sport, using ? activeId : null);
  // remembered by file, so a new upload starts closed
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = !!activeId && openFor === activeId && !!changes?.count;
  if (!(PAGES.includes(path) || path.startsWith("/player/")) || (!using && !auto.length && !expected)) return null;
  const good = !!using?.auto;
  const ago = using && <span className={cx("text-muted", changes && "max-sm:hidden")}>{agoText(using.at, now)}</span>;
  const line = (
    <FitRow className="items-center gap-x-2.5 whitespace-nowrap">
      <IUpload className={cx("h-4 w-4 shrink-0", using ? "text-pos" : "text-warn")} />
      <span className="font-semibold text-strong">{sport}<span className={cx(using && "max-sm:hidden")}> Projections</span></span>
      <span aria-hidden className="h-4 w-px shrink-0 bg-line-2" />
      {using ? (
        <>
          <span className="text-muted">{good ? <>Updated<span className="max-sm:hidden"> Automatically</span></> : using.blend ? "Blended" : "Uploaded"} <b className="font-semibold tabular-nums text-fg">{clock(using.at)}</b></span>
          {good && <span className="sm:hidden"><AutoTag flush /></span>}
          {ago}
          {!good && auto[0] && <span className="text-muted max-sm:hidden">Last Automatic <b className="font-semibold tabular-nums text-fg">{clock(auto[0])}</b></span>}
        </>
      ) : auto[0] ? (
        <span className="text-muted">Automatic File from <b className="font-semibold tabular-nums text-fg">{clock(auto[0])}</b> Not in Use</span>
      ) : (
        <span className="text-muted">No Automatic Update Yet Today</span>
      )}
      <span className="ml-auto flex shrink-0 items-center gap-1 pl-2 font-semibold text-muted transition-colors group-hover:text-fg">
        {using && changes?.found ? changeText(changes.count) : <span className="max-sm:sr-only">View Files</span>}
        {changes?.count ? <IChevronDown className={cx("h-3.5 w-3.5 transition-transform", open && "rotate-180")} /> : <IChevron className="h-3.5 w-3.5" />}
      </span>
    </FitRow>
  );
  const row = "proj-glow group flex h-9 w-full items-center px-3 text-left text-[13px] transition-colors hover:bg-panel-2 [&>*]:min-w-0 [&>*]:flex-1";
  return (
    // z-[1]: the side panel's divider starts a little above the games row and would show through the bar
    <div className={cx("relative z-[1] mb-3 overflow-hidden rounded-xl border bg-panel", using ? "border-pos/30" : "proj-warn border-warn/30")}>
      {changes?.count ? <button onClick={() => setOpenFor(open ? null : activeId!)} aria-expanded={open} className={row}>{line}</button>
        : <Link href="/projections" title="See today's projection files" className={row}>{line}</Link>}
      {open && changes?.found && (
        <div className="max-h-[65vh] overflow-y-auto overscroll-contain">
          <Changes sport={sport} found={changes.found} compared={changes.compared} cards link={<Link href="/projections" className="shrink-0 text-[13px] font-semibold text-muted hover:text-fg">Every Upload Today</Link>} />
        </div>
      )}
    </div>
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

export function AutoTag({ flush }: { flush?: boolean }) {
  return <span className={cx("inline-block shrink-0 rounded bg-pos/15 px-1.5 text-[11px] font-semibold leading-[18px] text-pos", !flush && "ml-2")}>Automatic</span>;
}
