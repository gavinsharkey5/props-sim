"use client";
import { useEffect } from "react";
import Link from "next/link";
import { UPLOAD_STEPS, useUpload } from "@/store/upload";
import { IX } from "./icons";
import { cx } from "./ui";
import { Changes } from "./UploadChanges";

/** How long the finished card stays, counted only while the tab is in view. */
const STAY = 15;

function Mark({ state }: { state: "busy" | "done" | "warn" | "error" }) {
  if (state === "busy") return <span className="h-6 w-6 shrink-0 animate-spin rounded-full border-[3px] border-line-2 border-t-pos motion-reduce:animate-none" />;
  return (
    <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full text-bg", state === "done" ? "bg-pos" : state === "warn" ? "bg-warn" : "bg-neg")}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={state === "done" ? "M5 13l4.5 4.5L19 7" : "M12 5v9M12 19v.01"} />
      </svg>
    </span>
  );
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Progress of a projections upload, on every page: a bar that follows the real steps, then a clear finish. */
export default function UploadProgress() {
  const { status: s, close } = useUpload();
  const total = UPLOAD_STEPS.length;
  const done = !!s && !s.error && s.step >= total;
  const changed = !!s?.changes?.games.length;
  const fades = done && !s.unsaved && !changed; // a list of changes stays until it's closed
  useEffect(() => {
    if (!fades) return;
    let seen = 0;
    const t = setInterval(() => { if (document.visibilityState === "visible" && ++seen >= STAY) close(); }, 1000);
    return () => clearInterval(t);
  }, [fades, s, close]);
  if (!s) return null;

  const state = s.error ? "error" : !done ? "busy" : s.unsaved ? "warn" : "done";
  const time = s.loadedAt && clock(s.loadedAt);
  const pct = done ? 100 : Math.round(((s.step + 0.5) / total) * 100);
  return (
    <div className="pointer-events-none fixed inset-x-3 top-[calc(var(--view-y,0px)+64px)] z-50 flex justify-center">
      <div role={s.error ? "alert" : "status"} className={cx("pointer-events-auto w-full overflow-hidden rounded-xl border bg-panel shadow-2xl", changed ? (s.sport === "NBA" ? "max-w-[480px]" : "max-w-[510px]") : "max-w-[420px]", state === "done" ? "border-pos" : state === "warn" ? "border-warn" : state === "error" ? "border-neg" : "border-line-2")}>
        <div className="flex items-start gap-3 p-4">
          <Mark state={state} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3 leading-6">
              <p className="text-[15px] font-semibold text-strong">
                {s.error ? `${s.sport} Projections Not Loaded` : done ? `${s.sport} Projections Loaded` : `Loading ${s.sport} Projections`}
              </p>
              {done && time && <span className="shrink-0 whitespace-nowrap text-[13px] text-dim">{time}</span>}
            </div>
            <p className="mt-0.5 text-[13.5px] text-muted">
              {s.error ?? (done ? <><b className="font-semibold text-fg">{s.matched}</b> of {s.players} players have props today</> : `Step ${s.step + 1} of ${total}: ${UPLOAD_STEPS[s.step]}`)}
            </p>
            {s.unsaved && <p className="mt-1 text-[13.5px] text-warn">The board is updated, but the file didn&apos;t save, so Paper Trades won&apos;t use it. Upload it again to retry.</p>}
            {s.error && <p className="mt-1 truncate text-[13px] text-dim">{s.file}</p>}
            {s.error && <Link href="/projections" onClick={close} className="mt-1 inline-block text-[13.5px] font-semibold text-fg underline underline-offset-2">Open Projections</Link>}
          </div>
          {(done || s.error) && <button onClick={close} aria-label="Close" className="relative -mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted after:absolute after:-inset-1.5 hover:bg-panel-2 hover:text-fg"><IX className="h-4 w-4" /></button>}
        </div>
        {!s.error && (
          <div role="progressbar" aria-label="Loading projections" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 bg-panel-2">
            <div className={cx("h-full transition-[width] duration-300 motion-reduce:transition-none", state === "warn" ? "bg-warn" : "bg-pos")} style={{ width: `${pct}%` }} />
          </div>
        )}
        {done && s.changes && <Changes key={s.loadedAt} sport={s.sport} found={s.changes} compared={s.compared} />}
      </div>
    </div>
  );
}
