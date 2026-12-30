"use client";
import { useEffect } from "react";
import { localDay } from "@/lib/archive/client";
import type { Sport } from "@/lib/types";
import { useApp, type ProjectionSet } from "@/store/app";
import { mergeAccount, missingSets, type AccountSets } from "./sync";

const API = "/api/projections/mine";
const EVERY = 2 * 60 * 1000;
type Answer = AccountSets & { user: string };

const isToday = (iso: string) => localDay(iso) === localDay(new Date());
const call = <T,>(url: string, init?: RequestInit) =>
  fetch(url, { cache: "no-store", signal: AbortSignal.timeout(60000), ...init }).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);
const send = (method: "POST" | "DELETE", body: unknown) => call<Answer>(API, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Changes made here. An answer asked for before the latest one is out of date and is dropped. */
let changes = 0, sending = 0;

async function apply(d: Answer) {
  const asked = changes;
  const got = await Promise.all(missingSets(useApp.getState(), d, isToday).map((id) => call<ProjectionSet>(`${API}?id=${encodeURIComponent(id)}`)));
  if (asked !== changes) return;
  const app = useApp.getState();
  const next = mergeAccount(app, d, d.user, got.filter((s) => s != null), isToday);
  // the board recalculates when the list is replaced, so leave it alone when nothing changed
  if (next.projectionSets.length === app.projectionSets.length && next.projectionSets.every((s, i) => s === app.projectionSets[i])) next.projectionSets = app.projectionSets;
  if (JSON.stringify(next.activeSet) === JSON.stringify(app.activeSet)) next.activeSet = app.activeSet;
  app.set(next);
}

async function change(run: () => Promise<Answer | null>): Promise<boolean> {
  const mine = ++changes;
  sending++;
  const d = await run().finally(() => { sending--; });
  if (d && mine === changes) await apply(d);
  return !!d;
}

/** Save a file to the account, in use there if it's in use here. One that doesn't save is sent again by the next check. */
export function pushSet(id: string): Promise<boolean> {
  return change(async () => {
    const { projectionSets, activeSet } = useApp.getState();
    const s = projectionSets.find((x) => x.id === id);
    if (!s || s.sample) return null;
    const d = await send("POST", { set: s, use: activeSet[s.sport] === id });
    const cur = d && useApp.getState().projectionSets.find((x) => x.id === id);
    if (!cur) return d && send("DELETE", { id }); // deleted while it was saving
    useApp.getState().upsertSet({ ...cur, synced: true });
    return d;
  });
}

/** Use another file for a sport, or none (null), on every device. */
export function chooseSet(sport: Sport, id: string | null) {
  const app = useApp.getState();
  app.set({ activeSet: { ...app.activeSet, [sport]: id } });
  void change(() => send("POST", { sport, id }));
}

/** Delete a file on every device. The archive keeps its copy. */
export function removeSet(id: string) {
  useApp.getState().deleteSet(id);
  void change(() => send("DELETE", { id }));
}

let checking = false;
/** Get what other devices changed, then send anything that hasn't reached the account. */
async function check() {
  if (checking || sending) return;
  checking = true;
  try {
    const asked = changes;
    const d = await call<Answer>(API);
    if (!d || asked !== changes) return;
    await apply(d);
    if (asked !== changes) return;
    for (const s of useApp.getState().projectionSets) if (!s.synced && !s.sample && isToday(s.createdAt)) await pushSet(s.id);
  } finally {
    checking = false;
  }
}

/** Keeps the projections in this browser the same as the account's: on load, when the page comes back into view, and every 2 minutes. */
export function useAccountSets(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const tick = () => { if (!document.hidden) void check(); };
    tick();
    const t = setInterval(tick, EVERY);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [ready]);
}
