"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { IDownload, IInfo, IUpload } from "./icons";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { templateCsv } from "@/lib/projectionTemplate";
import { useProjections } from "@/lib/useProjections";
import { useQuickUpload } from "./ProjectionPicker";
import { cx } from "./ui";

/** Downloads a blank projections file listing today's players. */
export function TemplateButton({ className }: { className?: string }) {
  const sport = useApp((s) => s.sport);
  const { slate } = useSportData(sport);
  const save = () => {
    if (!slate) return;
    const url = URL.createObjectURL(new Blob([templateCsv(slate, sport)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sport.toLowerCase()}-projections-template.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <button onClick={save} disabled={!slate} className={cx("inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-panel-2 px-3 text-[13px] font-semibold text-fg hover:bg-line disabled:opacity-50", className)}><IDownload className="h-3.5 w-3.5" />Download {sport} Template</button>;
}

/** `slim` is the one on every board: a small pill on phones, full size from tablets up. */
function UploadButton({ up, slim }: { up: ReturnType<typeof useQuickUpload>; slim?: boolean }) {
  return (
    <>
      <button onClick={up.open} className={cx("upload-glow relative flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-pos px-4 text-[14px] font-semibold text-on-accent", slim && "max-sm:h-8 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-[12.5px] max-sm:after:absolute max-sm:after:-inset-1.5")}><IUpload className={cx("h-4 w-4 shrink-0", slim && "max-sm:h-3.5 max-sm:w-3.5")} />Upload Projections</button>
      {up.input}
    </>
  );
}

const LINK = "flex h-9 items-center rounded-lg bg-panel-2 px-3 text-[13px] font-semibold text-fg hover:bg-line";

/** For pages that only work with projections (`page` names it): upload them, or go to a page that doesn't need them. */
export default function LoadProjections({ page = "Plays" }: { page?: string }) {
  const sport = useApp((s) => s.sport);
  const up = useQuickUpload(true);
  const other: [string, string][] = [["/parlays", "Build a Parlay"], ["/cards", "Player Cards"], ["/ladders", "Ladders"], ["/props", "Props"], ["/odds", "Odds Grid"], ...(sport === "NFL" ? [["/compare", "Compare Players"] as [string, string]] : [])];
  return (
    <div className="rounded-xl border border-dashed border-line-2 bg-panel p-6 text-center sm:p-8">
      <p className="mb-1 font-medium">{page} {page.endsWith("s") ? "need" : "needs"} today&apos;s {sport} projections</p>
      <p className="mb-4 text-sm text-muted">Pick your RotoGrinders CSV (or FantasyPros / Unabated file). Columns are detected and players matched automatically.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <UploadButton up={up} />
        <TemplateButton className="h-10" />
      </div>
      {up.toast && <div className="mt-3">{up.toast}</div>}
      <div className="mt-6 border-t border-line pt-5">
        <p className="mb-3 text-sm text-muted">No projections? These work without them:</p>
        <div className="flex flex-wrap justify-center gap-2">{other.map(([href, l]) => <Link key={href} href={href} className={LINK}>{l}</Link>)}</div>
      </div>
    </div>
  );
}

const INFO: [string, string[]][] = [
  ["What it does", [
    "Projections are a forecast of each player's stats for today.",
    "The site compares yours with every book's price.",
    "You see fair odds, edges and suggested plays.",
    "Until you upload, it uses each player's last 10 games.",
  ]],
  ["What to upload", [
    "A CSV or Excel file from RotoGrinders, FantasyPros or Unabated works as is.",
    "To make your own, download the template. It lists today's players with a column for each stat.",
    "Fill in what you have and leave the rest blank.",
  ]],
];

/** Shown on every board while the last-10 default is in use, i.e. until projections are uploaded. */
export function UploadHint() {
  const sport = useApp((s) => s.sport);
  const { isDefault, hideEdges } = useProjections(sport);
  const up = useQuickUpload(true);
  const [info, setInfo] = useState(false);
  const id = useId();
  if (!isDefault) return up.toast ? <div className="mt-4">{up.toast}</div> : null;
  return (
    <div className="mt-4 rounded-xl bg-panel px-3 py-2 sm:px-4 sm:py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1">
          <p className="text-[13px] text-muted sm:text-[14px]">
            <b className="font-semibold text-strong sm:hidden">{hideEdges ? "Last 10 games" : "Last 10 averages"}</b>
            <span className="max-sm:hidden"><b className="font-semibold text-strong">{hideEdges ? "Based on last 10 games." : "Edges use last 10 averages."}</b> {hideEdges ? "Upload projections to see fair odds and edges." : "Upload projections for today's edges."}</span>
          </p>
          <button onClick={() => setInfo(!info)} aria-expanded={info} aria-controls={info ? id : undefined} aria-label="What uploading projections does" title="What uploading projections does"
            className={cx("relative grid h-7 w-7 shrink-0 place-items-center rounded-full after:absolute after:-inset-1.5 hover:text-fg", info ? "text-fg" : "text-muted")}><IInfo className="h-4 w-4" /></button>
        </div>
        <UploadButton up={up} slim />
      </div>
      {info && (
        <div id={id} className="mt-2 border-t border-line pb-1 pt-3 text-[13px] leading-relaxed text-muted">
          <div className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
            {INFO.map(([title, items]) => (
              <div key={title}>
                <p className="font-semibold text-fg">{title}</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 marker:text-dim">{items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </div>
          <TemplateButton className="mt-3" />
        </div>
      )}
      {up.toast && <div className="mt-2">{up.toast}</div>}
    </div>
  );
}
