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
import DataStatus from "../DataStatus";
import ProjectionPicker, { useQuickUpload } from "../ProjectionPicker";
import { MARKET_BY_KEY, marketsFor } from "@/lib/markets";
import { BookBadge, cx } from "../ui";
import LayoutCards from "./LayoutCards";
import LayoutList from "./LayoutList";
import AltLadder from "./AltLadder";

// Archived alternatives (not linked in the UI). Reachable with /edges?layout=b or /edges?layout=c.
const LayoutMatrix = dynamic(() => import("./archive/LayoutMatrix"));
const LayoutSlipBuilder = dynamic(() => import("./archive/LayoutSlipBuilder"));

export default function EdgesPage() {
  const app = useApp();
  const { sport, edgePrefs, setEdgePrefs, settings, selectedGames } = app;
  const { slate, evals, loading, hasProjections } = useEvaluated(sport);
  const layout = useSearchParams().get("layout");
  const [loadingSample, setLoadingSample] = useState(false);

  const [now] = useState(() => Date.now());
  const upcoming = useMemo(() => evals.filter((e) => e.game.status === "pregame" && new Date(e.game.start).getTime() > now), [evals, now]);
  const startedGames = slate ? slate.games.filter((g) => g.status !== "pregame" || new Date(g.start).getTime() <= now).length : 0;
  const opps = useMemo(
    () =>
      findEdges(upcoming, {
        myBooks: settings.myBooks, threshold: edgePrefs.threshold, includeAlts: edgePrefs.includeAlts,
        kellyMult: settings.kellyFraction, games: selectedGames, minLiquidity: edgePrefs.minLiquidity ?? 10,
        minOdds: edgePrefs.minOdds ?? -400, maxOdds: edgePrefs.maxOdds ?? 300, requireAgree: edgePrefs.requireAgree ?? true,
      }),
    [upcoming, settings.myBooks, settings.kellyFraction, edgePrefs.threshold, edgePrefs.includeAlts, edgePrefs.minLiquidity, edgePrefs.minOdds, edgePrefs.maxOdds, edgePrefs.requireAgree, selectedGames],
  );
  const [mk, setMk] = useState("all");
  const up = useQuickUpload();
  const mkCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const o of opps) c[o.e.market.key] = (c[o.e.market.key] ?? 0) + 1;
    return c;
  }, [opps]);
  const players = useMemo(() => {
    const g = groupByPlayer(mk === "all" ? opps : opps.filter((o) => o.e.market.key === mk));
    if (edgePrefs.sort === "time") g.sort((a, b) => a.e.game.start.localeCompare(b.e.game.start) || b.best.edge - a.best.edge);
    return g;
  }, [opps, edgePrefs.sort, mk]);

  const loadSample = async () => {
    if (!slate) return;
    setLoadingSample(true);
    try {
      const parsed = parseCsvText(await (await fetch(`/api/sample-projections/${sport}`)).text());
      const rows = buildRows(parsed, autoMap(parsed.columns, sport), sport, Object.values(slate.players), slate.teams, app.aliases);
      const id = `set-${Date.now().toString(36)}`;
      app.upsertSet({ id, name: `Sample ${sport}`, sport, createdAt: new Date().toISOString(), rows, sample: true });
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
        <h1 className="page-title text-xl font-bold">Edges <span className="text-pos">{edgePrefs.threshold}%+</span></h1>
        {(layout === "b" || layout === "c") && (
          <Link href="/edges" className="rounded-md bg-warn/15 px-2 py-1 text-xs text-warn">Archived layout {layout.toUpperCase()} · back</Link>
        )}
        <span className="ml-auto text-xs text-muted">{players.length} players · {opps.length} edges · {multi} with multiple</span>
      </div>

      <DataStatus sport={sport} />
      <GameStrip slate={slate} />
      {(selectedGames.length > 0 || startedGames > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
          {selectedGames.length > 0 && (
            <span>
              Showing {selectedGames.length} of {slate.games.length} games.{" "}
              <button onClick={() => app.set({ selectedGames: [] })} className="font-semibold underline">Show all</button>
            </span>
          )}
          {startedGames > 0 && <span>{startedGames} game{startedGames > 1 ? "s" : ""} already started — hidden.</span>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5">
          <span className="text-muted">Min edge</span>
          <input type="number" min={0} max={100} step={0.5} value={edgePrefs.threshold} onChange={(e) => setEdgePrefs({ threshold: Math.max(0, +e.target.value || 0) })} className="w-12 bg-transparent font-semibold outline-none" />%
        </label>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-muted">
          <input type="checkbox" className="accent-green-500" checked={edgePrefs.includeAlts} onChange={(e) => setEdgePrefs({ includeAlts: e.target.checked })} /> Alt lines
        </label>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5" title="Kalshi / Polymarket prices with less liquidity than this are ignored">
          <span className="text-muted">Min liquidity $</span>
          <input type="number" min={0} value={edgePrefs.minLiquidity ?? 10} onChange={(e) => setEdgePrefs({ minLiquidity: Math.max(0, +e.target.value || 0) })} className="w-12 bg-transparent font-semibold outline-none" />
        </label>
        <label className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5" title="Only show prices inside this odds range (filters long shots)">
          <span className="text-muted">Odds</span>
          <input type="number" step={25} value={edgePrefs.minOdds ?? -400} onChange={(e) => setEdgePrefs({ minOdds: +e.target.value || -400 })} className="w-14 bg-transparent font-semibold outline-none" />
          <span className="text-dim">to +</span>
          <input type="number" step={25} value={edgePrefs.maxOdds ?? 300} onChange={(e) => setEdgePrefs({ maxOdds: +e.target.value || 300 })} className="w-12 bg-transparent font-semibold outline-none" />
        </label>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-muted" title="Only bets where your projection is on the bet's side of the line">
          <input type="checkbox" className="accent-green-500" checked={edgePrefs.requireAgree ?? true} onChange={(e) => setEdgePrefs({ requireAgree: e.target.checked })} /> Projection agrees
        </label>
        <div className="flex h-9 items-center rounded-lg border border-line bg-panel p-0.5">
          {([["edge", "Biggest edge"], ["time", "Game time"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setEdgePrefs({ sort: k })} className={cx("h-full rounded-md px-2.5", (edgePrefs.sort ?? "edge") === k ? "bg-panel-2 text-fg" : "text-muted")}>{l}</button>
          ))}
        </div>
        <div className="flex h-9 items-center rounded-lg border border-line bg-panel p-0.5">
          {([["list", "List"], ["cards", "Cards"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setEdgePrefs({ view: k })} className={cx("h-full rounded-md px-2.5", (edgePrefs.view ?? "list") === k ? "bg-panel-2 text-fg" : "text-muted")}>{l}</button>
          ))}
        </div>
        <ProjectionPicker />
        <Link href="/settings#books" className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-muted hover:text-fg" title="Books I can bet (edit in Settings)">
          <span>My books</span>
          {settings.myBooks.slice(0, 5).map((b) => <BookBadge key={b} book={b} size="xs" className="[&>span:last-child]:hidden" />)}
          {settings.myBooks.length > 5 && <span>+{settings.myBooks.length - 5}</span>}
        </Link>
      </div>

      {hasProjections && (
        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:-mx-5 sm:px-5">
          <button onClick={() => setMk("all")} className={cx("shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium", mk === "all" ? "border-pos/50 bg-pos/15 text-pos" : "border-line bg-panel text-muted hover:text-fg")}>
            Best per player <span className="opacity-60">{opps.length ? groupByPlayer(opps).length : 0}</span>
          </button>
          <button onClick={() => setMk("alts")} className={cx("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", mk === "alts" ? "border-warn/60 bg-warn/15 text-warn" : "border-warn/40 bg-panel text-warn/80 hover:text-warn")}>
            Alt Ladder {app.altPrefs.threshold}%+
          </button>
          {marketsFor(sport).filter((m) => mkCounts[m.key]).map((m) => (
            <button key={m.key} onClick={() => setMk(m.key)} className={cx("shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium", mk === m.key ? "border-pos/50 bg-pos/15 text-pos" : "border-line bg-panel text-muted hover:text-fg")}>
              {MARKET_BY_KEY[m.key].label} <span className="opacity-60">{mkCounts[m.key]}</span>
            </button>
          ))}
        </div>
      )}
      {!hasProjections && settings.fairSource === "proj" ? (
        <div className="rounded-xl border border-dashed border-line-2 bg-panel p-8 text-center">
          <p className="mb-1 font-medium">Upload today&apos;s {sport} projections to see edges</p>
          <p className="mb-4 text-sm text-muted">Pick your RotoGrinders CSV (or FantasyPros / Unabated file) — columns are detected and players matched automatically.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button onClick={up.open} className="h-10 rounded-lg bg-pos px-5 text-sm font-semibold text-on-accent">Upload projections</button>
            {up.input}
            <button onClick={loadSample} disabled={loadingSample} className="h-10 rounded-lg border border-line px-4 text-sm text-muted hover:text-fg disabled:opacity-60">{loadingSample ? "Loading…" : `Or try last-10-game averages`}</button>
          </div>
          {up.toast && <div className="mt-3">{up.toast}</div>}
        </div>
      ) : mk === "alts" ? (
        <AltLadder evals={selectedGames.length ? upcoming.filter((e) => selectedGames.includes(e.game.id)) : upcoming} />
      ) : !players.length ? (
        <div className="rounded-xl border border-line bg-panel p-10 text-center text-muted">No {mk === "all" ? "" : `${MARKET_BY_KEY[mk]?.label} `}props at {edgePrefs.threshold}%+ edge at your books right now. Try a lower min edge, or turn off “Projection agrees”.</div>
      ) : layout === "b" ? (
        <LayoutMatrix players={players} />
      ) : layout === "c" ? (
        <LayoutSlipBuilder opps={opps} players={players} />
      ) : edgePrefs.view === "cards" ? (
        <LayoutCards players={players} />
      ) : (
        <LayoutList players={players} />
      )}
    </div>
  );
}
