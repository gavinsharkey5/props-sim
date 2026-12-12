"use client";
import { useEffect } from "react";
import { useApp, type ProjectionSet } from "@/store/app";

/** Save a projection set to the site's archive. Resolves true when stored. */
export async function archiveSet(s: ProjectionSet): Promise<boolean> {
  if (s.blend || s.sample || !s.rows.length) return false;
  try {
    const r = await fetch("/api/archive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, sport: s.sport, name: s.name, fileName: s.fileName, uploadedAt: s.createdAt, rows: s.rows }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Archive right after upload and mark the set as saved. */
export function archiveNow(s: ProjectionSet) {
  void archiveSet(s).then((ok) => {
    if (!ok) return;
    const cur = useApp.getState().projectionSets.find((x) => x.id === s.id);
    if (cur) useApp.getState().upsertSet({ ...cur, archived: true });
  });
}

export const localDay = (iso: string | Date) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

let running = false;
/**
 * New day = clean slate. Projection sets uploaded before today (your local date) are saved to the archive
 * and removed from this browser, so no sport starts the day with yesterday's numbers loaded.
 * If the archive can't be reached the set is only switched off and retried next time.
 */
export async function rollOverDay() {
  if (running) return;
  running = true;
  try {
    const today = localDay(new Date());
    const app = useApp.getState();
    const stale = app.projectionSets.filter((s) => localDay(s.createdAt) < today);
    if (!stale.length) return;
    const active = { ...app.activeSet };
    for (const k of Object.keys(active) as (keyof typeof active)[]) if (stale.some((s) => s.id === active[k])) active[k] = null;
    useApp.getState().set({ activeSet: active });
    for (const s of stale) {
      const ok = s.blend || s.sample || s.archived ? true : await archiveSet(s);
      if (ok) useApp.getState().deleteSet(s.id);
    }
  } finally {
    running = false;
  }
}

/** Run the day rollover on load, when the tab comes back into view, and every 10 minutes. */
export function useDailyRollover(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    void rollOverDay();
    const onVis = () => { if (document.visibilityState === "visible") void rollOverDay(); };
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(() => void rollOverDay(), 10 * 60 * 1000);
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, [ready]);
}
