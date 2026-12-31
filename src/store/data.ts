"use client";
import { useEffect } from "react";
import { create } from "zustand";
import type { OddsMeta, SlateBase } from "@/lib/data/provider";
import { isHiddenMarket } from "@/lib/markets";
import { oddsDue } from "@/lib/oddsAge";
import { posGroupsFor } from "@/lib/positions";
import type { BookGameLine, Prop, Sport } from "@/lib/types";

interface DataState {
  slates: Partial<Record<Sport, SlateBase>>;
  /** `hiddenProps`: markets kept off the site (see HIDDEN_MARKETS); only Compare reads them, for lines and prices. */
  odds: Partial<Record<Sport, { updatedAt: string; props: Prop[]; hiddenProps?: Prop[]; gameAt?: Record<string, number>; gameLines?: Record<string, BookGameLine[]>; meta?: OddsMeta }>>;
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
/** When each sport's odds were last asked for. */
const askedAt: Partial<Record<Sport, number>> = {};

/** Defense ranks can still be loading on the server right after a deploy: ask again a few times. */
const DEFENSE_RETRIES = 4;

/** `version` asks past the shared cache for a copy at least as new as those odds. */
async function loadSlate(sport: Sport, retry = 0, version?: string) {
  if (inflight.has(`s:${sport}`) || (useData.getState().slates[sport] && !retry)) return;
  inflight.add(`s:${sport}`);
  if (!retry) useData.setState((s) => ({ loading: { ...s.loading, [sport]: true } }));
  try {
    const r = await fetch(`/api/slate/${sport}${version ? `?v=${encodeURIComponent(version)}` : ""}`);
    if (!r.ok) throw new Error(`slate ${r.status}`);
    const slate: SlateBase = await r.json();
    const waiting = posGroupsFor(sport).length > 0 && !Object.keys(slate.dvp).length;
    if (!retry || !waiting) useData.setState((s) => ({ slates: { ...s.slates, [sport]: slate } }));
    if (waiting && retry < DEFENSE_RETRIES) setTimeout(() => loadSlate(sport, retry + 1), 25000);
  } catch (e) {
    useData.setState({ error: String(e) });
  } finally {
    inflight.delete(`s:${sport}`);
    useData.setState((s) => ({ loading: { ...s.loading, [sport]: false } }));
  }
}

/** When each sport's players were last asked for again. */
const playersAt: Partial<Record<Sport, number>> = {};

/** Odds can add a player after the page opened. Without his details no page can show him, so get the players again. */
function loadNewPlayers(sport: Sport, odds: { updatedAt: string; props: Prop[] }) {
  const slate = useData.getState().slates[sport];
  if (!slate || Date.now() - (playersAt[sport] ?? 0) < 60_000 || odds.props.every((p) => slate.players[p.playerId])) return;
  playersAt[sport] = Date.now();
  void loadSlate(sport, DEFENSE_RETRIES, odds.updatedAt);
}

async function loadOdds(sport: Sport, bust = false) {
  if (inflight.has(`o:${sport}`)) return;
  inflight.add(`o:${sport}`);
  askedAt[sport] = Date.now();
  try {
    // bust skips the 30s CDN cache right after a refresh
    const r = await fetch(`/api/odds/${sport}${bust ? `?t=${Date.now()}` : ""}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`odds ${r.status}`);
    const next: { updatedAt: string; props: Prop[]; hiddenProps?: Prop[]; gameAt?: Record<string, number>; gameLines?: Record<string, BookGameLine[]>; meta?: OddsMeta } = await r.json();
    next.hiddenProps = next.props.filter((p) => isHiddenMarket(sport, p.market));
    next.props = next.props.filter((p) => !isHiddenMarket(sport, p.market)); // before pricing, so a hidden combo can't replace a shown bet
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
    loadNewPlayers(sport, next);
  } catch (e) {
    useData.setState({ error: String(e) });
  } finally {
    inflight.delete(`o:${sport}`);
  }
}

/** Loads slate + odds for a sport and refreshes odds every 60s, however many parts of the page use it. */
export function useSportData(sport: Sport) {
  const slate = useData((s) => s.slates[sport]);
  const odds = useData((s) => s.odds[sport]);
  const loading = useData((s) => s.loading[sport]);
  useEffect(() => {
    loadSlate(sport);
    const ask = () => { if (oddsDue(askedAt[sport], Date.now())) loadOdds(sport); };
    if (useData.getState().odds[sport]) ask();
    else loadOdds(sport); // nothing to show yet: don't wait, even right after a failed try
    const t = setInterval(ask, 5000);
    return () => clearInterval(t);
  }, [sport]);
  return { slate, odds, loading: loading || !slate || !odds };
}

/** Ask the server to re-pull live odds now, then reload. */
export async function refreshNow(sport: Sport): Promise<string | null> {
  const r = await fetch(`/api/refresh/${sport}`, { method: "POST" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return j.error ?? `Refresh failed (${r.status})`;
  useData.setState((s) => {
    const slates = { ...s.slates };
    delete slates[sport];
    return { slates };
  });
  await Promise.all([loadSlate(sport), loadOdds(sport, true)]);
  return null;
}

/** Re-pull one game's odds now (about one event's worth of credits), then reload odds. */
export async function refreshGame(sport: Sport, gameId: string): Promise<string | null> {
  const r = await fetch(`/api/refresh/${sport}?game=${encodeURIComponent(gameId)}`, { method: "POST" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return j.error ?? `Refresh failed (${r.status})`;
  await loadOdds(sport, true);
  return null;
}
