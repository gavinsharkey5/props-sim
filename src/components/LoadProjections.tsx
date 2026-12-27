"use client";
import Link from "next/link";
import { IUpload } from "./icons";
import { useApp } from "@/store/app";
import { useProjections } from "@/lib/useProjections";
import { useQuickUpload } from "./ProjectionPicker";

function UploadButton({ up }: { up: ReturnType<typeof useQuickUpload> }) {
  return (
    <>
      <button onClick={up.open} className="upload-glow flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-pos px-4 text-[14px] font-semibold text-on-accent max-sm:flex-1"><IUpload className="h-4 w-4 shrink-0" />Upload Projections</button>
      {up.input}
    </>
  );
}

const LINK = "flex h-9 items-center rounded-lg bg-panel-2 px-3 text-[13px] font-semibold text-fg hover:bg-line";

/** For pages that only work with projections (`page` names it): upload them, or go to a page that doesn't need them. */
export default function LoadProjections({ page = "Plays" }: { page?: string }) {
  const sport = useApp((s) => s.sport);
  const up = useQuickUpload();
  const other: [string, string][] = [["/parlays", "Build a Parlay"], ["/cards", "Player Cards"], ["/ladders", "Ladders"], ["/props", "Props"], ["/odds", "Odds Grid"], ...(sport === "NFL" ? [["/compare", "Compare Players"] as [string, string]] : [])];
  return (
    <div className="rounded-xl border border-dashed border-line-2 bg-panel p-6 text-center sm:p-8">
      <p className="mb-1 font-medium">{page} {page.endsWith("s") ? "need" : "needs"} today&apos;s {sport} projections</p>
      <p className="mb-4 text-sm text-muted">Pick your RotoGrinders CSV (or FantasyPros / Unabated file). Columns are detected and players matched automatically.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <UploadButton up={up} />
      </div>
      {up.toast && <div className="mt-3">{up.toast}</div>}
      <div className="mt-6 border-t border-line pt-5">
        <p className="mb-3 text-sm text-muted">No projections? These work without them:</p>
        <div className="flex flex-wrap justify-center gap-2">{other.map(([href, l]) => <Link key={href} href={href} className={LINK}>{l}</Link>)}</div>
      </div>
    </div>
  );
}

/** Shown on every board while the last-10 default is in use, i.e. until projections are uploaded. */
export function UploadHint() {
  const sport = useApp((s) => s.sport);
  const { isDefault, hideEdges } = useProjections(sport);
  const up = useQuickUpload();
  if (!isDefault) return up.toast ? <div className="mt-4">{up.toast}</div> : null;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl bg-panel px-4 py-3">
      <p className="text-[14px] text-muted"><b className="font-semibold text-strong">{hideEdges ? "Based on last 10 games." : "Edges use last 10 averages."}</b> {hideEdges ? "Upload projections to see fair odds and edges." : "Upload projections for today's edges."}</p>
      <div className="flex max-sm:w-full"><UploadButton up={up} /></div>
      {up.toast}
    </div>
  );
}
