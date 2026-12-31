"use client";
import { useEffect } from "react";
import type { BetLimits } from "@/lib/betLimits";
import { useApp } from "@/store/app";

const API = "/api/limits";
type Answer = { user: string; limits: BetLimits | null };
const call = (init?: RequestInit) =>
  fetch(API, { cache: "no-store", signal: AbortSignal.timeout(30000), ...init }).then((r) => (r.ok ? (r.json() as Promise<Answer>) : null)).catch(() => null);

let edits = 0, checking = false, again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Change your limits here, then save them to the account once you stop typing. */
export function changeLimits(betLimits: BetLimits) {
  edits++;
  const app = useApp.getState();
  app.setSettings({ betLimits });
  app.set({ limitsSync: { ...app.limitsSync, unsaved: true } });
  clearTimeout(timer);
  timer = setTimeout(() => void check(), 700);
}

/** Use the account's limits, or send the ones changed here. Changes made under another account are never sent to this one. */
async function check() {
  if (checking) { again = true; return; }
  checking = true;
  try {
    const asked = edits;
    const d = await call();
    if (!d) return; // offline: what's here stays, and goes out with the next check
    const { limitsSync, settings, set, setSettings } = useApp.getState();
    const mine = !limitsSync?.user || limitsSync.user === d.user;
    if (mine && limitsSync?.unsaved) {
      const sent = edits;
      const saved = await call({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limits: settings.betLimits ?? {} }) });
      if (saved) set({ limitsSync: { user: saved.user, unsaved: sent !== edits } });
      return;
    }
    if (asked !== edits) return;
    if (JSON.stringify(d.limits ?? {}) !== JSON.stringify(settings.betLimits ?? {})) setSettings({ betLimits: d.limits ?? {} });
    if (limitsSync?.user !== d.user || limitsSync.unsaved) set({ limitsSync: { user: d.user, unsaved: false } });
  } finally {
    checking = false;
    if (again) { again = false; void check(); }
  }
}

/** Keeps the bet limits in this browser the same as the account's: on load and when the page comes back into view. */
export function useAccountLimits(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const tick = () => { if (!document.hidden) void check(); };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => document.removeEventListener("visibilitychange", tick);
  }, [ready]);
}
