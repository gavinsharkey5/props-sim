"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/store/app";
import { useEvaluated } from "@/lib/useEvaluated";
import { findEdges, groupByPlayer } from "@/lib/edges";
import { autoMap, buildRows, parseCsvText } from "@/lib/projections";
import GameStrip from "../GameStrip";
import ProjectionPicker from "../ProjectionPicker";
import { BookBadge } from "../ui";
import LayoutCards from "./LayoutCards";

// Archived alternatives (not linked in the UI). Reachable with /edges?layout=b or /edges?layout=c.
const LayoutMatrix = dynamic(() => import("./archive/LayoutMatrix"));
const LayoutSlipBuilder = dynamic(() => import("./archive/LayoutSlipBuilder"));

export default function EdgesPage() {
  const app = useApp();
  const { sport, edgePrefs, setEdgePrefs, settings, selectedGames } = app;
  const { slate, evals, loading, hasProjections } = useEvaluated(sport);
  const layout = useSearchParams().get("layout");
  const [loadingSample, setLoadingSample] = useState(false);

  const opps = useMemo(
    () => findEdges(evals, { myBooks: settings.myBooks, threshold: edgePrefs.threshold, includeAlts: edgePrefs.includeAlts, kellyMult: settings.kellyFraction, games: selectedGames }),
    [evals, settings.myBooks, settings.kellyFraction, edgePrefs.threshold, edgePrefs.includeAlts, selectedGames],
  );
  const players = useMemo(() => groupByPlayer(opps), [opps]);

  const loadSample = async () => {
    if (!slate) return;
    setLoadingSample(true);
    try {
      const parsed = parseCsvText(await (await fetch(`/api/sample-projections/${sport}`)).text());
      const rows = buildRows(parsed, autoMap(parsed.columns, sport), sport, Object.values(slate.players), slate.teams, app.aliases);
      const id = `set-${Date.now().toString(36)}`;
      app.upsertSet({ id, name: `Sample ${sport}`, sport, createdAt: new Date().toISOString(), rows });
      app.set({ activeSet: { ...app.activeSet, [sport]: id } });
    } finally {
      setLoadingSample(false);
    }
  };

  if (loading || !slate) return <div className="p-8 text-muted">Loading {sport} slate…</div>;

  const multi = players.filter((p) => p.opps.length > 1).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Edges <span className="text-pos">{edgePrefs.threshold}%+</span></h1>
        {(layout === "b" || layout === "c") && (
          <Link href="/edges" className="rounded-md bg-warn/15 px-2 py-1 text-xs text-warn">Archived layout {layout.toUpperCase()} · back to cards</Link>
        )}
        <span className="ml-auto text-xs text-muted">{players.length} players · {opps.length} edges · {multi} with multiple</span>
      </div>

      <GameStrip slate={slate} />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5">
          <span className="text-muted">Min edge</span>
          <input type="number" min={0} max={100} step={1} value={edgePrefs.threshold} onChange={(e) => setEdgePrefs({ threshold: Math.max(0, +e.target.value || 0) })} className="w-12 bg-transparent font-semibold outline-none" />%
        </label>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-muted">
          <input type="checkbox" className="accent-green-500" checked={edgePrefs.includeAlts} onChange={(e) => setEdgePrefs({ includeAlts: e.target.checked })} /> Alt lines
        </label>
        <ProjectionPicker />
        <Link href="/settings#books" className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-muted hover:text-fg" title="Books I can bet (edit in Settings)">
          <span>My books</span>
          {settings.myBooks.slice(0, 5).map((b) => <BookBadge key={b} book={b} size="xs" className="[&>span:last-child]:hidden" />)}
          {settings.myBooks.length > 5 && <span>+{settings.myBooks.length - 5}</span>}
        </Link>
      </div>

      {!hasProjections && settings.fairSource === "proj" ? (
        <div className="rounded-xl border border-dashed border-line-2 bg-panel p-8 text-center">
          <p className="mb-1 font-medium">Edges need projections</p>
          <p className="mb-4 text-sm text-muted">Upload your {sport} projections, or load the sample set to try the layouts.</p>
          <div className="flex justify-center gap-2">
            <button onClick={loadSample} disabled={loadingSample} className="h-10 rounded-lg bg-pos px-4 text-sm font-semibold text-black disabled:opacity-60">{loadingSample ? "Loading…" : `Load sample ${sport} projections`}</button>
            <Link href="/projections" className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm text-muted hover:text-fg">Upload projections</Link>
          </div>
        </div>
      ) : !players.length ? (
        <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">No props at {edgePrefs.threshold}%+ edge at your books right now. Try a lower threshold.</div>
      ) : layout === "b" ? (
        <LayoutMatrix players={players} />
      ) : layout === "c" ? (
        <LayoutSlipBuilder opps={opps} players={players} />
      ) : (
        <LayoutCards players={players} />
      )}
    </div>
  );
}
