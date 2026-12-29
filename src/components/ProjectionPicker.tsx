"use client";
import { useRef } from "react";
import { useApp } from "@/store/app";
import { applyNewSet, trackUpload, waitForSlate } from "@/store/upload";
import { autoMap, buildRows, parseFile } from "@/lib/projections";
import { isOwnSet } from "@/lib/defaults";
import { cx } from "./ui";
import { IUpload } from "./icons";

/** One-click upload: pick a CSV/XLSX, columns are auto-mapped, players matched, and the set is saved + activated. UploadProgress shows how it's going. */
export function useQuickUpload() {
  const sport = useApp((s) => s.sport);
  const ref = useRef<HTMLInputElement>(null);

  const onFile = async (f: File) => {
    const up = trackUpload(sport, f.name);
    try {
      const parsed = await parseFile(f);
      const mapping = autoMap(parsed.columns, sport);
      if (!mapping.player && !(mapping.first_name && mapping.last_name)) return up.fail("Couldn't find a player name column. Choose the columns yourself on Projections.");
      await up.step(1);
      const slate = await waitForSlate(sport);
      if (!slate) return up.fail("Today's games didn't load. Refresh the page and upload again.");
      const rows = buildRows(parsed, mapping, sport, Object.values(slate.players), slate.teams, useApp.getState().aliases);
      if (!rows.length) return up.fail("No projections found. The stat columns look empty.");
      const now = new Date();
      const name = `${f.name.replace(/\.(csv|xlsx|xls)$/i, "")} · ${now.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
      await applyNewSet({ id: `set-${now.getTime().toString(36)}`, sport, name, fileName: f.name, createdAt: now.toISOString(), rows }, up);
    } catch (e) {
      up.fail(`Couldn't read this file. ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const input = (
    <input ref={ref} type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
  );
  return { open: () => ref.current?.click(), input };
}

export default function ProjectionPicker({ compact, toolbar, prominent, bar, fileOnly, noPhoneUpload }: { noPhoneUpload?: boolean /* in the page menu: phones get the file list only */; fileOnly?: boolean /* just the file menu, where another Upload button is in view */; compact?: boolean; toolbar?: boolean; prominent?: boolean /* green until projections are uploaded, and on phones only until then */; bar?: boolean /* on a one-line toolbar: shrinks with it (see .bar-x1 in globals.css) */ }) {
  const { sport, projectionSets, activeSet, set } = useApp();
  const up = useQuickUpload();
  const sets = projectionSets.filter((s) => s.sport === sport && !s.sample);
  const active = sets.some((s) => s.id === activeSet[sport]) ? activeSet[sport]! : "";
  const glow = prominent && !isOwnSet(activeSet[sport], projectionSets);
  if (toolbar)
    // Grid toolbar: active file picker + one Upload button
    return (
      <span className={cx("relative inline-flex items-center gap-2", prominent && !glow && "max-sm:hidden")}>
        {sets.length > 0 && (
          <select value={active} onChange={(e) => set({ activeSet: { ...activeSet, [sport]: e.target.value || null } })} title="Projection file in use"
            className={cx(bar && "bar-shrink bar-x2", glow && "max-sm:hidden", "h-9 w-36 shrink-0 truncate rounded-lg border border-line bg-panel px-2 text-[13px] text-fg outline-none hover:border-muted/50")}>
            <option value="">Last 10 Avg</option>
            {[...sets].reverse().map((s) => <option key={s.id} value={s.id}>{s.name}{s.blend ? " (blend)" : ""}</option>)}
          </select>
        )}
        {!fileOnly && <button onClick={up.open} aria-label="Upload" title="Upload a RotoGrinders / FantasyPros / Unabated CSV — columns are detected automatically"
          className={cx("inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold", noPhoneUpload && "max-sm:hidden", glow ? "upload-glow bg-pos text-on-accent" : "bg-panel-2 text-fg ring-1 ring-line-2 hover:bg-line")}>
          <IUpload className="h-3.5 w-3.5" /> {glow ? <span>Upload<span className="bar-x1"> Projections</span></span> : <span className={bar ? "bar-x1" : undefined}>Upload</span>}
        </button>}
        {up.input}
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {sets.length > 0 && (
        <label className={cx("inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2 text-xs", compact && "h-8")}>
          <span className="text-muted">Projections</span>
          <select value={active} onChange={(e) => set({ activeSet: { ...activeSet, [sport]: e.target.value || null } })} className="max-w-48 bg-transparent font-medium outline-none">
            <option value="">Last 10 Avg</option>
            {[...sets].reverse().map((s) => <option key={s.id} value={s.id}>{s.name}{s.blend ? " (blend)" : ""}</option>)}
          </select>
        </label>
      )}
      <button
        onClick={up.open}
        className={cx("inline-flex items-center gap-1.5 rounded-lg border border-dashed border-pos/50 px-3 text-xs font-medium text-pos hover:bg-pos/10", compact ? "h-8" : "h-9")}
        title="Upload a RotoGrinders / FantasyPros / Unabated CSV — columns are detected automatically"
      >
        <IUpload className="h-3.5 w-3.5" /> {sets.length ? "Upload New" : "Upload Projections"}
      </button>
      {up.input}
    </span>
  );
}
