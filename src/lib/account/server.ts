import { createHash } from "node:crypto";
import { del } from "@vercel/blob";
import { readJson, updateJson, writeJson } from "@/lib/archive/server";
import type { BetLimits } from "@/lib/betLimits";
import type { ProjectionSet } from "@/store/app";
import type { Sport } from "@/lib/types";
import { pruneAccount, type AccountSets } from "./sync";

/** Each account's loaded projection files, so they show on every device it signs in on. Server only. */
const EMPTY: AccountSets = { sets: [], active: {} };
/** A code instead of the email. */
export const accountKey = (email: string | null) => (email ? createHash("sha256").update(email).digest("hex").slice(0, 24) : "local");
const indexFile = (email: string | null) => `projections/accounts/${accountKey(email)}/index.json`;
const setFile = (email: string | null, id: string) => `projections/accounts/${accountKey(email)}/sets/${id}.json`;

/** Throws when it can't be read: an empty answer would make browsers drop their files. */
export const loadAccount = (email: string | null) => updateJson<AccountSets>(indexFile(email), EMPTY, () => null);
export const loadAccountSet = (email: string | null, id: string) => readJson<ProjectionSet>(setFile(email, id));

/** Save one file, and with `use` make it the one its sport uses. */
export async function saveAccountSet(email: string | null, s: ProjectionSet, use: boolean, now = new Date()): Promise<AccountSets> {
  await writeJson(setFile(email, s.id), s);
  let dropped: string[] = [];
  const saved = await updateJson<AccountSets>(indexFile(email), EMPTY, (cur) => {
    const p = pruneAccount(cur, now.getTime());
    dropped = p.dropped.filter((id) => id !== s.id);
    return {
      sets: [...p.kept.sets.filter((x) => x.id !== s.id), { id: s.id, sport: s.sport, name: s.name, createdAt: s.createdAt }],
      active: use ? { ...cur.active, [s.sport]: { id: s.id, at: now.toISOString() } } : cur.active,
    };
  });
  await dropFiles(email, dropped);
  return saved;
}

/** Use another file, or none (null). A file the account doesn't have is ignored. */
export const chooseAccountSet = (email: string | null, sport: Sport, id: string | null, now = new Date()) =>
  updateJson<AccountSets>(indexFile(email), EMPTY, (cur) =>
    id && !cur.sets.some((s) => s.id === id) ? null : { ...cur, active: { ...cur.active, [sport]: { id, at: now.toISOString() } } });

export async function removeAccountSet(email: string | null, id: string, now = new Date()): Promise<AccountSets> {
  const saved = await updateJson<AccountSets>(indexFile(email), EMPTY, (cur) => {
    if (!cur.sets.some((s) => s.id === id)) return null;
    const active = { ...cur.active };
    for (const k of Object.keys(active) as Sport[]) if (active[k]?.id === id) active[k] = { id: null, at: now.toISOString() };
    return { sets: cur.sets.filter((s) => s.id !== id), active };
  });
  await dropFiles(email, [id]);
  return saved;
}

async function dropFiles(email: string | null, ids: string[]) {
  if (ids.length && !process.env.ARCHIVE_DIR) await del(ids.map((id) => setFile(email, id))).catch(() => undefined);
}

const limitsFile = (email: string | null) => `projections/accounts/${accountKey(email)}/limits.json`;
/** The account's bet limits; null when none were ever saved. Throws when they can't be read. */
export const loadLimits = async (email: string | null) => (await updateJson<{ limits: BetLimits | null }>(limitsFile(email), { limits: null }, () => null)).limits;
export const saveLimits = async (email: string | null, limits: BetLimits) => (await updateJson<{ limits: BetLimits | null }>(limitsFile(email), { limits: null }, () => ({ limits }))).limits;
