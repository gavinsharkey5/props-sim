"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { create } from "zustand";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { autoMap, buildRows, normName, parseFile } from "@/lib/projections";
import { cx } from "./ui";
import { IUpload } from "./icons";
import { archiveNow } from "@/lib/archive/client";

type Msg = { ok: boolean; text: string } | null;
/** The upload bar's message. It lives outside the bar because loading projections can swap the whole board, bar included. */
const useBarMsg = create<{ msg: Msg; setMsg: (msg: Msg) => void }>((set) => ({ msg: null, setMsg: (msg) => set({ msg }) }));

/** One-click upload: pick a CSV/XLSX, columns are auto-mapped, players matched, and the set is saved + activated. */
export function useQuickUpload(bar = false) {
  const app = useApp();
  const { sport } = app;
  const { slate } = useSportData(sport);
  const ref = useRef<HTMLInputElement>(null);
  const local = useState<Msg>(null);
  const shared = useBarMsg();
  const [msg, setMsg] = bar ? [shared.msg, shared.setMsg] as const : local;
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 9000);
    return () => clearTimeout(t);
  }, [msg, setMsg]);

  const onFile = async (f: File) => {
    if (!slate) return setMsg({ ok: false, text: "Slate still loading — try again in a moment." });
    try {
      const parsed = await parseFile(f);
      const mapping = autoMap(parsed.columns, sport);
      if (!mapping.player && !(mapping.first_name && mapping.last_name)) {
        return setMsg({ ok: false, text: "Couldn't find a player-name column. Use Projections → Map columns." });
      }
      const rows = buildRows(parsed, mapping, sport, Object.values(slate.players), slate.teams, app.aliases);
      if (!rows.length) {
        return setMsg({ ok: false, text: `No projections found in ${f.name} — the stat columns look empty.` });
      }
      const matched = rows.filter((r) => r.playerId).length;
      const id = `set-${Date.now().toString(36)}`;
      const name = `${f.name.replace(/\.(csv|xlsx|xls)$/i, "")} · ${new Date().toLocaleDateString([], { month: "short", day: "numeric" })}`;
      const set = { id, sport, name, fileName: f.name, createdAt: new Date().toISOString(), rows };
      app.upsertSet(set);
      archiveNow(set);
      app.set({ activeSet: { ...app.activeSet, [sport]: id } });
      const al = { ...app.aliases };
      for (const r of rows) if (r.playerId && (r.matchScore ?? 0) < 0.93) al[`${normName(r.name)}|${r.team.toUpperCase()}`] = r.playerId;
      app.set({ aliases: al });
      setMsg({ ok: true, text: `Loaded ${rows.length} players · ${matched} have props today${rows.length - matched ? ` (${rows.length - matched} not on today's board)` : ""}.` });
    } catch (e) {
      setMsg({ ok: false, text: `Couldn't read ${f.name}: ${String(e)}` });
    }
  };

  const input = (
    <input ref={ref} type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
  );
  const toast = msg ? (
    <span className={cx("rounded-md px-2 py-1 text-[11px]", msg.ok ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg")}>
      {msg.text} {!msg.ok && <Link href="/projections" className="underline">Open Projections</Link>}
    </span>
  ) : null;
  return { open: () => ref.current?.click(), input, toast };
}

export default function ProjectionPicker({ compact, toolbar, bar }: { compact?: boolean; toolbar?: boolean; bar?: boolean /* on a one-line toolbar: shrinks with it (see .bar-x1 in globals.css) */ }) {
  const { sport, projectionSets, activeSet, set } = useApp();
  const up = useQuickUpload();
  const sets = projectionSets.filter((s) => s.sport === sport && !s.sample);
  const active = sets.some((s) => s.id === activeSet[sport]) ? activeSet[sport]! : "";
  if (toolbar)
    // Grid toolbar: active file picker + one green Upload button; upload result pops up underneath
    return (
      <span className="relative inline-flex items-center gap-2">
        {sets.length > 0 && (
          <select value={active} onChange={(e) => set({ activeSet: { ...activeSet, [sport]: e.target.value || null } })} title="Projection file in use"
            className={cx(bar && "bar-shrink bar-x2", "h-9 w-36 shrink-0 truncate rounded-lg border border-line bg-panel px-2 text-[13px] text-fg outline-none hover:border-muted/50")}>
            <option value="">Last 10 Avg</option>
            {[...sets].reverse().map((s) => <option key={s.id} value={s.id}>{s.name}{s.blend ? " (blend)" : ""}</option>)}
          </select>
        )}
        <button onClick={up.open} aria-label="Upload" title="Upload a RotoGrinders / FantasyPros / Unabated CSV — columns are detected automatically"
          className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-panel-2 px-3 text-[13px] font-semibold text-fg ring-1 ring-line-2 hover:bg-line">
          <IUpload className="h-3.5 w-3.5" /> <span className={bar ? "bar-x1" : undefined}>Upload</span>
        </button>
        {up.input}
        {up.toast && <span className="absolute right-0 top-11 z-40 whitespace-nowrap shadow-xl">{up.toast}</span>}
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
      {up.toast}
    </span>
  );
}
