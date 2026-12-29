"use client";
import { create } from "zustand";
import { archiveNow } from "@/lib/archive/client";
import { normName } from "@/lib/projections";
import type { Sport } from "@/lib/types";
import { useApp, type ProjectionSet } from "./app";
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

/** Puts a new file on the board and saves it, moving the card along. Finished means both are done. */
export async function applyNewSet(set: ProjectionSet, up: ReturnType<typeof trackUpload>) {
  const { sport, id, rows } = set;
  up.update({ players: rows.length, matched: rows.filter((r) => r.playerId).length });
  await up.step(2);
  const app = useApp.getState();
  app.upsertSet(set);
  // remember loose and manual matches for next time
  const aliases = { ...app.aliases };
  for (const r of rows) if (r.playerId && (r.matchScore ?? 0) < 0.93) aliases[`${normName(r.name)}|${r.team.toUpperCase()}`] = r.playerId;
  app.set({ activeSet: { ...app.activeSet, [sport]: id }, aliases });
  await painted(); // the board recalculates in this redraw
  up.update({ loadedAt: new Date().toISOString() });
  await up.step(3);
  const saved = await archiveNow(set);
  up.update({ step: UPLOAD_STEPS.length, unsaved: !saved });
}
