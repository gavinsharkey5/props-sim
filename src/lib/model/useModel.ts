"use client";
import { useEffect, useState } from "react";
import type { ModelData } from "./types";

/** The NFL model from /api/model, fetched once per page load and shared by every component. */
let cache: ModelData | null | undefined;
let inflight: Promise<ModelData | null> | null = null;
const subs = new Set<(m: ModelData | null) => void>();

function load(): Promise<ModelData | null> {
  inflight ??= fetch("/api/model", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j?.model ?? null) as ModelData | null)
    .catch(() => null)
    .then((m) => { cache = m; subs.forEach((f) => f(m)); return m; });
  return inflight;
}

export function setModel(m: ModelData | null) { cache = m; inflight = Promise.resolve(m); subs.forEach((f) => f(m)); }

export function useModel(enabled = true): { model: ModelData | null; loading: boolean } {
  const [m, setM] = useState<ModelData | null | undefined>(cache);
  useEffect(() => {
    if (!enabled) return;
    subs.add(setM);
    if (cache === undefined) load(); else setM(cache);
    return () => { subs.delete(setM); };
  }, [enabled]);
  return { model: m ?? null, loading: enabled && m === undefined };
}
