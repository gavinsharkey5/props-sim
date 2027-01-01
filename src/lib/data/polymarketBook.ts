/** Which Polymarket US market each of a game's props is. Two requests to its public API a game (no key; docs.polymarket.us). */
import { findEvent, matchMarkets, type PolyEvent, type PolyMarket } from "../polymarket";
import type { Prop, Sport } from "../types";

async function get<T>(path: string, revalidate?: number): Promise<T> {
  const r = await fetch(`https://gateway.polymarket.us${path}`, { signal: AbortSignal.timeout(10_000), ...(revalidate ? { next: { revalidate } } : { cache: "no-store" as const }) });
  if (!r.ok) throw new Error(`Polymarket ${r.status}`);
  return (await r.json()) as T;
}

export async function gameMarkets(sport: Sport, g: { home: string; away: string; start: string; props: Prop[]; nameOf: (id: string) => string | undefined }): Promise<Record<string, string>> {
  const { events } = await get<{ events?: PolyEvent[] }>(`/v2/leagues/${sport.toLowerCase()}/events?limit=100`, 600);
  const ev = findEvent(events ?? [], g.home, g.away, g.start);
  if (!ev) return {};
  const full = await get<{ event?: { markets?: PolyMarket[] }; markets?: PolyMarket[] }>(`/v1/events/slug/${encodeURIComponent(ev.slug)}`);
  return matchMarkets(full.event?.markets ?? full.markets ?? [], g.props, g.nameOf);
}
