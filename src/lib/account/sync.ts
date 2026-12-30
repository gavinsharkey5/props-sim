import type { ProjectionSet } from "@/store/app";
import type { Sport } from "@/lib/types";

/** What the server keeps for one account: the files it uploaded, and which one each sport uses. */
export interface AccountSets {
  sets: { id: string; sport: Sport; name: string; createdAt: string }[];
  /** `id` null: switched back to last-10 averages. `at` is when it was chosen, by the server's clock. */
  active: Partial<Record<Sport, { id: string | null; at: string }>>;
}

/** The part of the browser's saved state that follows the account. */
export interface LocalSets {
  projectionSets: ProjectionSet[];
  activeSet: Partial<Record<Sport, string | null>>;
  /** the newest choice already applied here, by sport */
  activeAt?: Partial<Record<Sport, string>>;
  /** whose files these are (a code, not the email) */
  syncedAs?: string;
}

const KEEP_MS = 48 * 3600e3;
/** Files only last the day in the browser, so the server drops them after two (which covers every time zone). The archive keeps its own copy. */
export function pruneAccount(a: AccountSets, now: number): { kept: AccountSets; dropped: string[] } {
  const old = (s: { createdAt: string }) => now - Date.parse(s.createdAt) > KEEP_MS;
  return { kept: { ...a, sets: a.sets.filter((s) => !old(s)) }, dropped: a.sets.filter(old).map((s) => s.id) };
}

/** The account's files from today that this browser doesn't have yet. */
export const missingSets = (local: LocalSets, remote: AccountSets, isToday: (iso: string) => boolean) =>
  remote.sets.filter((r) => isToday(r.createdAt) && !local.projectionSets.some((s) => s.id === r.id)).map((r) => r.id);

/**
 * Bring this browser in line with the account: add files uploaded elsewhere, drop ones deleted elsewhere, and use the
 * file chosen last. A file that hasn't reached the account yet stays, and stays in use if it's newer than that choice.
 */
export function mergeAccount(local: LocalSets, remote: AccountSets, user: string, fetched: ProjectionSet[], isToday: (iso: string) => boolean): LocalSets {
  const names = new Map(remote.sets.map((r) => [r.id, r.name]));
  const have = new Set(local.projectionSets.map((s) => s.id));
  const projectionSets = [
    ...local.projectionSets.filter((s) => !s.synced || !isToday(s.createdAt) || names.has(s.id)),
    ...fetched.filter((s) => !have.has(s.id)).map((s) => ({ ...s, synced: true })),
  ].map((s) => (names.has(s.id) && (!s.synced || s.name !== names.get(s.id)) ? { ...s, synced: true, name: names.get(s.id)! } : s))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const here = (id: string | null | undefined) => projectionSets.find((s) => s.id === id);

  const activeSet = { ...local.activeSet };
  for (const k of Object.keys(activeSet) as Sport[]) if (activeSet[k] && !here(activeSet[k])) activeSet[k] = null;
  const activeAt = local.syncedAs === user ? { ...local.activeAt } : {};
  for (const [k, c] of Object.entries(remote.active) as [Sport, { id: string | null; at: string }][]) {
    if (c.at <= (activeAt[k] ?? "")) continue;
    if (c.id && !here(c.id)) continue; // yesterday's file, or one that didn't download: try again next time
    const mine = here(activeSet[k]);
    if (mine && !mine.synced && !mine.sample && mine.createdAt > c.at) continue;
    activeSet[k] = c.id;
    activeAt[k] = c.at;
  }
  return { projectionSets, activeSet, activeAt, syncedAs: user };
}
