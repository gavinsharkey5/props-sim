"use client";
import { useEffect } from "react";
import { create } from "zustand";
import type { SlateBase } from "@/lib/data/provider";
import type { Prop, Sport } from "@/lib/types";

interface DataState {
  slates: Partial<Record<Sport, SlateBase>>;
  odds: Partial<Record<Sport, { updatedAt: string; props: Prop[] }>>;
  /** `${propId}|${book}` -> ms timestamp of last change */
  changed: Record<string, number>;
  loading: Partial<Record<Sport, boolean>>;
  error?: string;
  clearUpdates: () => void;
}

export const useData = create<DataState>()((set) => ({
  slates: {},
  odds: {},
  changed: {},
  loading: {},
  clearUpdates: () => set({ changed: {} }),
}));

const inflight = new Set<string>();

async function loadSlate(sport: Sport) {
  if (inflight.has(`s:${sport}`) || useData.getState().slates[sport]) return;
  inflight.add(`s:${sport}`);
  useData.setState((s) => ({ loading: { ...s.loading, [sport]: true } }));
  try {
    const r = await fetch(`/api/slate/${sport}`);
    if (!r.ok) throw new Error(`slate ${r.status}`);
    const slate: SlateBase = await r.json();
    useData.setState((s) => ({ slates: { ...s.slates, [sport]: slate } }));
  } catch (e) {
    useData.setState({ error: String(e) });
  } finally {
    inflight.delete(`s:${sport}`);
    useData.setState((s) => ({ loading: { ...s.loading, [sport]: false } }));
  }
}

async function loadOdds(sport: Sport) {
  if (inflight.has(`o:${sport}`)) return;
  inflight.add(`o:${sport}`);
  try {
    const r = await fetch(`/api/odds/${sport}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`odds ${r.status}`);
    const next: { updatedAt: string; props: Prop[] } = await r.json();
    const prev = useData.getState().odds[sport];
    const changed: Record<string, number> = {};
    if (prev) {
      const pm = new Map(prev.props.map((p) => [p.id, p]));
      const now = Date.now();
      for (const p of next.props) {
        const o = pm.get(p.id);
        if (!o) continue;
        for (const b of p.books) {
          const ob = o.books.find((x) => x.book === b.book);
          if (ob && (ob.over !== b.over || ob.under !== b.under || ob.line !== b.line)) changed[`${p.id}|${b.book}`] = now;
        }
      }
    }
    useData.setState((s) => ({ odds: { ...s.odds, [sport]: next }, changed: { ...s.changed, ...changed } }));
  } catch (e) {
    useData.setState({ error: String(e) });
  } finally {
    inflight.delete(`o:${sport}`);
  }
}

/** Loads slate + odds for a sport and refreshes odds every 60s. */
export function useSportData(sport: Sport) {
  const slate = useData((s) => s.slates[sport]);
  const odds = useData((s) => s.odds[sport]);
  const loading = useData((s) => s.loading[sport]);
  useEffect(() => {
    loadSlate(sport);
    loadOdds(sport);
    const t = setInterval(() => loadOdds(sport), 60000);
    return () => clearInterval(t);
  }, [sport]);
  return { slate, odds, loading: loading || !slate || !odds };
}
