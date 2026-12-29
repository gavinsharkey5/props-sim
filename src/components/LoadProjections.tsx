"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { IChevronDown, IDownload, IInfo, IUpload } from "./icons";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { templateCsv } from "@/lib/projectionTemplate";
import { useProjections } from "@/lib/useProjections";
import { useQuickUpload } from "./ProjectionPicker";
import FitRow from "./FitRow";
import { usePopup } from "./plays/common";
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
  const up = useQuickUpload();
  const other: [string, string][] = [["/parlays", "Build a Parlay"], ["/cards", "Player Cards"], ["/ladders", "Ladders"], ["/props", "Props"], ["/odds", "Odds Grid"], ...(sport === "NFL" ? [["/compare", "Compare Players"] as [string, string]] : [])];
  return (
    <div className="rounded-xl border border-dashed border-line-2 bg-panel p-6 text-center sm:p-8">
      <p className="mb-1 font-medium">{page} {page.endsWith("s") ? "need" : "needs"} today&apos;s {sport} projections</p>
      <p className="mb-4 text-sm text-muted">Pick your RotoGrinders CSV (or FantasyPros / Unabated file). Columns are detected and players matched automatically.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <UploadButton up={up} />
        <TemplateButton className="h-10" />
      </div>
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
    "You see Fair Odds, Edge % and suggested plays.",
    "Until you upload, it uses each player's last 10 games.",
  ]],
  ["What to upload", [
    "A CSV or Excel file from RotoGrinders, FantasyPros or Unabated works as is.",
    "To make your own, download the template. It lists today's players with a column for each stat.",
    "Fill in what you have and leave the rest blank.",
  ]],
];

function HowItWorks({ className }: { className?: string }) {
  return (
    <div className="text-[13px] leading-relaxed text-muted">
      <div className={cx("grid gap-x-10 gap-y-3", className)}>
        {INFO.map(([title, items]) => (
          <div key={title}>
            <p className="font-semibold text-fg">{title}</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 marker:text-dim">{items.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        ))}
      </div>
      <TemplateButton className="mt-3" />
    </div>
  );
}

/** The same hint as one small control, for a toolbar row. `tail`: classes for the words after the button, to drop them where the row is tight. `bare`: a file menu beside it already says what is in use. */
export function UploadInline({ bare, tail, className }: { bare?: boolean; tail?: string; className?: string }) {
  const sport = useApp((s) => s.sport);
  const { isDefault, hideEdges } = useProjections(sport);
  const up = useQuickUpload();
  const { open, setOpen, ref } = usePopup();
  const id = useId();
  if (!isDefault) return null;
  const info = (
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={open ? id : undefined} aria-label="How projections work" title="How projections work"
      className={cx("grid h-9 w-8 shrink-0 place-items-center hover:text-fg", open ? "text-fg" : "text-muted")}><IInfo className="h-4 w-4" /></button>
  );
  const upload = (label: string, size: string) => (
    <button type="button" onClick={up.open} aria-label="Upload Projections" title="Upload projections to see Fair Odds and Edge %"
      className={cx("flex items-center justify-center gap-1.5 whitespace-nowrap bg-pos font-semibold text-on-accent hover:brightness-110", size)}>
      <IUpload className="h-3.5 w-3.5 shrink-0" />{label}
    </button>
  );
  return (
    <div ref={ref} className={cx("shrink-0 max-sm:grow sm:relative", className)}>
      {/* one sentence, with the button as its verb */}
      {!bare && (
        <div className="hidden h-9 items-center whitespace-nowrap rounded-lg bg-panel pl-3.5 pr-1 text-[13px] text-muted sm:flex">
          <span>Showing L10</span><span aria-hidden className="mx-3 h-4 w-px bg-line-2" />
          {upload("Upload", "h-7 rounded-md px-2.5 text-[13px]")}
          <span className={cx("ml-2.5 mr-0.5 font-medium text-fg", tail)}>{hideEdges ? "to see Fair Odds and Edge %" : "Your Own Projections"}</span>
          {info}
        </div>
      )}
      {/* phones, or beside a file menu: no room for the sentence */}
      <div className={cx("flex items-center gap-1.5 sm:gap-2", !bare && "sm:hidden")}>
        <div className={cx("flex h-9 items-center rounded-lg bg-panel", bare ? "px-0.5" : "pl-2.5 pr-0.5")}>
          {!bare && <b className="whitespace-nowrap text-[13px] font-semibold text-fg">Showing L10</b>}
          {info}
        </div>
        {upload(bare ? "Upload" : "Upload Projections", "h-9 rounded-lg px-3 text-[13px] max-sm:grow")}
      </div>
      {up.input}
      {open && <div id={id} className="absolute inset-x-3 z-30 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-line-2 bg-panel p-4 shadow-2xl sm:inset-x-auto sm:left-0 sm:w-[320px]"><HowItWorks /></div>}
    </div>
  );
}

/** Player Cards and Ladders: one button at the end of the filters row (on phones, beside Books), with its help on the "i". Hovering says what it is for. `short`: classes that drop "Projections" where the row is tight. */
export function UploadBarButton({ short, className }: { short: string; className?: string }) {
  const sport = useApp((s) => s.sport);
  const { isDefault, hideEdges } = useProjections(sport);
  const up = useQuickUpload();
  const { open, setOpen, ref } = usePopup();
  const id = useId();
  if (!isDefault) return null;
  return (
    <div ref={ref} className={cx("group/up shrink-0 sm:relative", className)}>
      <div className="flex h-9 items-center overflow-hidden rounded-lg bg-pos text-on-accent">
        <button type="button" onClick={up.open} aria-label="Upload Projections" aria-describedby={`${id}-tip`} className="flex h-full items-center gap-1.5 whitespace-nowrap pl-3 pr-2 text-[13px] sm:pl-3.5 sm:pr-2.5 font-semibold hover:brightness-110">
          <IUpload className="h-3.5 w-3.5 shrink-0" /><span>Upload<span className={short}> Projections</span></span>
        </button>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={open ? id : undefined} aria-label="How projections work" className="grid h-full w-8 place-items-center border-l border-black/20 hover:brightness-110"><IInfo className="h-4 w-4" /></button>
      </div>
      {up.input}
      <div id={`${id}-tip`} role="tooltip" className={cx("pointer-events-none absolute right-0 top-full z-30 mt-2 hidden w-max rounded-lg border border-line-2 bg-panel px-3 py-2 text-[13px] leading-snug text-muted shadow-2xl", !open && "sm:group-hover/up:block sm:group-focus-within/up:block")}>
        <b className="block font-semibold text-fg">Showing L10</b>{hideEdges ? "Upload to see Fair Odds and Edge %." : "Upload to use Your Own Projections."}
      </div>
      {open && <div id={id} className="absolute inset-x-3 z-30 mt-2 max-h-[70vh] overflow-y-auto sm:inset-x-auto sm:right-0 sm:w-[320px] rounded-xl border border-line-2 bg-panel p-4 shadow-2xl"><HowItWorks /></div>}
    </div>
  );
}

/** UploadInline on a row of its own, for phones on the boards whose rows are already full. */
export function UploadPhoneRow() {
  const sport = useApp((s) => s.sport);
  const { isDefault } = useProjections(sport);
  return isDefault ? <FitRow className="w-full items-center sm:hidden"><UploadInline /></FitRow> : null;
}

/** Shown on TD Allocation while the last-10 default is in use, i.e. until projections are uploaded. */
export function UploadHint() {
  const sport = useApp((s) => s.sport);
  const { isDefault, hideEdges } = useProjections(sport);
  const up = useQuickUpload();
  const [info, setInfo] = useState(false);
  const id = useId();
  if (!isDefault) return null;
  const toggle = { type: "button" as const, onClick: () => setInfo(!info), "aria-expanded": info, "aria-controls": info ? id : undefined };
  return (
    <div className="mt-4 rounded-xl bg-panel px-3 py-2 sm:px-4 sm:py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1 md:hidden">
          <b className="whitespace-nowrap text-[13px] font-semibold text-strong">{hideEdges ? "L10 results" : "L10 averages"}</b>
          <button {...toggle} aria-label="How projections work" className={cx("relative grid h-7 w-7 shrink-0 place-items-center rounded-full after:absolute after:-inset-1.5 hover:text-fg", info ? "text-fg" : "text-muted")}><IInfo className="h-4 w-4" /></button>
        </div>
        <div className="min-w-0 max-md:hidden">
          <p className="text-[15px] font-semibold leading-snug text-strong">{hideEdges ? "See Fair Odds and Edge %" : "Use Your Own Projections"}</p>
          <p className="text-[13px] leading-snug text-muted">{hideEdges ? "Showing L10 results until you upload." : "Edges use L10 averages until you do."}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button {...toggle} className={cx("flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[13px] font-medium hover:text-fg max-md:hidden", info ? "text-fg" : "text-muted")}>How It Works<IChevronDown className={cx("h-3.5 w-3.5 transition-transform", info && "rotate-180")} /></button>
          <UploadButton up={up} slim />
        </div>
      </div>
      {info && (
        <div id={id} className="mt-2 border-t border-line pb-1 pt-3"><HowItWorks className="sm:grid-cols-2" /></div>
      )}
    </div>
  );
}
