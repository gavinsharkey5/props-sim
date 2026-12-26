"use client";
import { useState } from "react";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { autoMap, buildRows, parseCsvText } from "@/lib/projections";
import { useQuickUpload } from "./ProjectionPicker";

/** Shown when nothing can be priced yet: upload today's file, or try last-10-game averages. */
export default function LoadProjections() {
  const app = useApp();
  const { sport } = app;
  const { slate } = useSportData(sport);
  const up = useQuickUpload();
  const [busy, setBusy] = useState(false);

  const loadSample = async () => {
    if (!slate) return;
    setBusy(true);
    try {
      const parsed = parseCsvText(await (await fetch(`/api/sample-projections/${sport}`)).text());
      const rows = buildRows(parsed, autoMap(parsed.columns, sport), sport, Object.values(slate.players), slate.teams, app.aliases);
      const id = `set-${Date.now().toString(36)}`;
      app.upsertSet({ id, name: `Sample ${sport}`, sport, createdAt: new Date().toISOString(), rows, sample: true });
      app.set({ activeSet: { ...app.activeSet, [sport]: id } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-dashed border-line-2 bg-panel p-8 text-center">
      <p className="mb-1 font-medium">Upload today&apos;s {sport} projections to see plays</p>
      <p className="mb-4 text-sm text-muted">Pick your RotoGrinders CSV (or FantasyPros / Unabated file). Columns are detected and players matched automatically.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={up.open} className="h-10 rounded-lg bg-pos px-5 text-sm font-semibold text-on-accent">Upload projections</button>
        {up.input}
        <button onClick={loadSample} disabled={busy} className="h-10 rounded-lg border border-line px-4 text-sm text-muted hover:text-fg disabled:opacity-60">{busy ? "Loading…" : "Or try last-10-game averages"}</button>
      </div>
      {up.toast && <div className="mt-3">{up.toast}</div>}
    </div>
  );
}
