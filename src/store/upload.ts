"use client";
import { create } from "zustand";
import { pushSet } from "@/lib/account/client";
import { archiveNow, localDay } from "@/lib/archive/client";
import type { ArchiveEntry, ArchivedSet } from "@/lib/archive/types";
import { previousUpload, projectionChanges, type ProjectionChanges } from "@/lib/projectionChanges";
import { normName } from "@/lib/projections";
import type { Sport } from "@/lib/types";
import { useApp, type ProjectionRow, type ProjectionSet } from "./app";
import { useData } from "./data";

export const UPLOAD_STEPS = ["Reading your file", "Matching players", "Updating the board", "Saving"] as const;

export interface UploadStatus {
  sport: Sport;
  file: string;
  /** index into UPLOAD_STEPS; UPLOAD_STEPS.length once finished */
  step: number;
  players?: number;
  matched?: number;
  /** when the new numbers were on the board */
  loadedAt?: string;
  /** on the board, but the copy Paper Trades reads didn't save */
  unsaved?: boolean;
  /** what moved since the day's previous upload; not set for the first one, or if that file can't be read */
  changes?: ProjectionChanges;
  /** the two files compared, for marking who is on Plays as Min Edge and the other choices there change */
  compared?: { before: ProjectionRow[]; after: ProjectionRow[] };
  error?: string;
}

/** The projections upload in progress, or the last one until it's closed. Shown by UploadProgress on every page. */
export const useUpload = create<{ status: UploadStatus | null; close: () => void }>((set) => ({ status: null, close: () => set({ status: null }) }));

/** Lets the screen redraw before slow work blocks it. A hidden tab never redraws, so it only waits a moment. */
const painted = () => new Promise<void>((done) => {
  const t = setTimeout(done, 120);
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); done(); }, 0));
});

/** Starts a new upload on the card. A later upload takes the card over, and this one stops reporting. */
export function trackUpload(sport: Sport, file: string, step = 0) {
  let mine: UploadStatus = { sport, file, step };
  useUpload.setState({ status: mine });
  const update = (p: Partial<UploadStatus>) => {
    if (useUpload.getState().status !== mine) return;
    mine = { ...mine, ...p };
    useUpload.setState({ status: mine });
  };
  return { update, step: (n: number) => { update({ step: n }); return painted(); }, fail: (error: string) => update({ error }) };
}

/** Today's games and odds, waiting for them if the page only just opened. Null if the games don't arrive. */
export async function waitForSlate(sport: Sport, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const { slates, odds } = useData.getState();
    if ((slates[sport] && odds[sport]) || Date.now() > end) return slates[sport] ?? null;
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** The day's previous file for this sport: from this browser, or from the archive when a later one was uploaded elsewhere. */
async function lastUpload(set: ProjectionSet, own: ProjectionSet[]): Promise<{ rows: ProjectionSet["rows"]; createdAt: string } | null> {
  const get = <T,>(url: string) => fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);
  const pick = <T extends { sport: Sport; at: string }>(l: T[]) => previousUpload(l, set.sport, set.createdAt, localDay);
  const mine = pick(own.filter((s) => !s.blend && !s.sample).map((s) => ({ sport: s.sport, at: s.createdAt, set: s })));
  const list = await get<{ entries?: ArchiveEntry[] }>("/api/archive");
  const stored = pick((list?.entries ?? []).filter((e) => e.id !== set.id).map((e) => ({ sport: e.sport, at: e.uploadedAt, id: e.id })));
  if (stored && (!mine || stored.at > mine.at)) {
    const a = await get<ArchivedSet>(`/api/archive/${encodeURIComponent(stored.id)}`);
    if (a?.rows) return { rows: a.rows, createdAt: a.uploadedAt };
  }
  return mine ? mine.set : null;
}

/** Puts a new file on the board and saves it, moving the card along. Finished means both are done. */
export async function applyNewSet(set: ProjectionSet, up: ReturnType<typeof trackUpload>) {
  const { sport, id, rows } = set;
  up.update({ players: rows.length, matched: rows.filter((r) => r.playerId).length });
  await up.step(2);
  const app = useApp.getState();
  const before = lastUpload(set, app.projectionSets); // runs alongside, so it doesn't hold up the board or the save
  app.upsertSet(set);
  // remember loose and manual matches for next time
  const aliases = { ...app.aliases };
  for (const r of rows) if (r.playerId && (r.matchScore ?? 0) < 0.93) aliases[`${normName(r.name)}|${r.team.toUpperCase()}`] = r.playerId;
  app.set({ activeSet: { ...app.activeSet, [sport]: id }, aliases });
  await painted(); // the board recalculates in this redraw
  up.update({ loadedAt: new Date().toISOString() });
  await up.step(3);
  const saved = await archiveNow(set);
  await pushSet(id); // if this fails, the next check sends it again
  up.update({ step: UPLOAD_STEPS.length, unsaved: !saved });
  const last = await before, slate = useData.getState().slates[sport];
  if (last && slate) up.update({ changes: projectionChanges(sport, last, rows, slate), compared: { before: last.rows, after: rows } });
}
