"use client";
import { useEffect } from "react";
import { useApp, type ProjectionRow, type ProjectionSet } from "@/store/app";
import type { Sport } from "@/lib/types";
import { archiveFileName, fillDoubles, parseArchiveFileName as parseArchiveFileNameLazy } from "./format";

/** Save a projection set to the site's archive. Resolves true when stored. */
export async function archiveSet(s: ProjectionSet): Promise<boolean> {
  if (s.blend || s.sample || !s.rows.length) return false;
  return postArchive({ id: s.id, sport: s.sport, name: s.name, sourceFile: s.fileName, uploadedAt: s.createdAt, rows: s.rows });
}

/** Keep a timestamp already in the uploaded file's name (e.g. ..._1210ET), else name it by the upload time. */
function nameFor(sport: Sport, uploadedAt: string, sourceFile?: string) {
  const own = sourceFile ? parseArchiveFileNameLazy(sourceFile) : null;
  return archiveFileName(sport, own && own.sport === sport ? own.date : uploadedAt);
}

/** Store rows under the Unabated-style name, with double/triple-double chances filled in for NBA. */
export async function postArchive(a: { id: string; sport: Sport; name: string; sourceFile?: string; uploadedAt: string; rows: ProjectionRow[]; fileName?: string }): Promise<boolean> {
  let rows = a.rows, doubles: "file" | "simulated" | "mixed" | undefined;
  if (a.sport === "NBA") {
    const f = fillDoubles(rows);
    rows = f.rows;
    doubles = f.simulated === 0 ? "file" : f.simulated >= a.rows.length ? "simulated" : "mixed";
  }
  try {
    const r = await fetch("/api/archive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...a, rows, doubles, fileName: a.fileName ?? nameFor(a.sport, a.uploadedAt, a.sourceFile) }),
      signal: AbortSignal.timeout(60000), // a stuck save must end, or the upload would never show as finished
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Sent on window when the paper-trading run started by an upload here has finished. */
export const PAPER_RAN = "paper-ran";

/** Archive right after upload and mark the set as saved. Resolves true when stored. */
export function archiveNow(s: ProjectionSet): Promise<boolean> {
  return archiveSet(s).then((ok) => {
    if (!ok) return false;
    // check paper trades against the new file now, not at the next 15-minute run: tip can be minutes away
    void fetch("/api/paper/run", { cache: "no-store" }).then((r) => { if (r.ok) window.dispatchEvent(new Event(PAPER_RAN)); }).catch(() => null);
    const cur = useApp.getState().projectionSets.find((x) => x.id === s.id);
    if (cur) useApp.getState().upsertSet({ ...cur, archived: true });
    return true;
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

/** While the site is open, nudge the paper-trading check (logs 25%+ DD/TD plays, grades finished games) every 15 minutes. */
export function usePaperPing(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const ping = () => {
      try {
        const last = Number(localStorage.getItem("propsim-paper-ping") ?? 0);
        if (Date.now() - last < 15 * 60 * 1000) return;
        localStorage.setItem("propsim-paper-ping", String(Date.now()));
      } catch { /* storage blocked: ping anyway */ }
      void fetch("/api/paper/run", { cache: "no-store" }).catch(() => null);
    };
    ping();
    const t = setInterval(ping, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [ready]);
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

/**
 * Add past projection files to the archive (CSV/XLSX, or a .zip of them). The upload time comes from
 * a name like "projections-nba (12-11-2026, 5-01 PM).csv", else the file's modified time.
 * Re-importing the same file name overwrites it rather than duplicating.
 */
export async function importArchiveFiles(files: File[], fallbackSport: Sport, onProgress?: (done: number, total: number) => void) {
  const { unzipSync } = await import("fflate");
  const { autoMap, buildRows, parseCsvText, parseFile } = await import("@/lib/projections");
  const items: { name: string; lastModified: number; parse: () => Promise<ReturnType<typeof parseCsvText>> }[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const z = unzipSync(new Uint8Array(await f.arrayBuffer()));
      for (const [path, data] of Object.entries(z)) {
        const name = path.split("/").pop() ?? path;
        if (!/\.csv$/i.test(name) || name.startsWith(".") || path.includes("__MACOSX")) continue;
        items.push({ name, lastModified: f.lastModified, parse: async () => parseCsvText(new TextDecoder().decode(data)) });
      }
    } else if (/\.(csv|xlsx|xls)$/i.test(f.name)) {
      items.push({ name: f.name, lastModified: f.lastModified, parse: () => parseFile(f) });
    }
  }
  const results: { name: string; ok: boolean; players: number; error?: string }[] = [];
  let done = 0;
  for (const it of items) {
    try {
      const meta = parseArchiveFileNameLazy(it.name);
      const sport = meta?.sport ?? fallbackSport;
      const parsed = await it.parse();
      const mapping = autoMap(parsed.columns, sport);
      const rows = buildRows(parsed, mapping, sport, [], {}, {});
      if (!rows.length) throw new Error("no projections found");
      const when = (meta?.date ?? new Date(it.lastModified)).toISOString();
      const fileName = archiveFileName(sport, when);
      const ok = await postArchive({ id: `imp-${hashName(fileName)}`, sport, name: fileName.replace(/\.csv$/i, ""), sourceFile: it.name === fileName ? undefined : it.name, uploadedAt: when, rows, fileName });
      results.push({ name: it.name, ok, players: rows.length, error: ok ? undefined : "couldn't save" });
    } catch (e) {
      results.push({ name: it.name, ok: false, players: 0, error: String((e as Error).message ?? e) });
    }
    onProgress?.(++done, items.length);
  }
  return results;
}

function hashName(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
