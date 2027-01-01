/**
 * Polymarket US order books, from its public API (no key; docs.polymarket.us). Every bet is its own request and the limit is
 * 25 a second, so this asks for one game at a time and only for prices the site shows.
 */
import { depthOf, findEvent, matchMarkets, type GameDepth, type PolyBook, type PolyEvent, type PolyMarket } from "../polymarket";
import type { BookGameLine, Prop, Sport } from "../types";

const API = "https://gateway.polymarket.us";
const GAP_MS = 50; // 20 requests a second
const BUDGET_MS = 40_000; // the route stops at 60 seconds

let slot = 0;
async function turn() {
  const now = Date.now();
  slot = Math.max(now, slot + GAP_MS);
  if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
}

async function get<T>(path: string, revalidate = 0): Promise<T> {
  await turn();
  const r = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(10_000), ...(revalidate ? { next: { revalidate } } : { cache: "no-store" as const }) });
  if (!r.ok) throw Object.assign(new Error(`Polymarket ${r.status}`), { status: r.status });
  return (await r.json()) as T;
}

/** `complete` is false when some amounts couldn't be read, so the answer shouldn't be kept for long. */
export async function gameDepth(sport: Sport, g: { home: string; away: string; start: string; props: Prop[]; lines?: BookGameLine; nameOf: (id: string) => string | undefined }): Promise<{ depth: GameDepth; complete: boolean }> {
  const depth: GameDepth = {};
  const { events } = await get<{ events?: PolyEvent[] }>(`/v2/leagues/${sport.toLowerCase()}/events?limit=100`, 600);
  const ev = findEvent(events ?? [], g.home, g.away, g.start);
  if (!ev) return { depth, complete: true };
  const full = await get<{ event?: { markets?: PolyMarket[] }; markets?: PolyMarket[] }>(`/v1/events/slug/${encodeURIComponent(ev.slug)}`);
  const todo = matchMarkets(full.event?.markets ?? full.markets ?? [], g.props, g.nameOf, g.lines, g.home);
  const stopAt = Date.now() + BUDGET_MS;
  let next = 0, complete = true, limited = false;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < todo.length) {
      if (limited || Date.now() > stopAt) { complete = false; return; }
      const m = todo[next++];
      try {
        const r = await get<{ marketData?: PolyBook }>(`/v1/markets/${encodeURIComponent(m.slug)}/book`);
        if (r.marketData) depth[m.key] = depthOf(r.marketData, m.flip);
      } catch (e) {
        complete = false;
        if ((e as { status?: number }).status === 429) limited = true; // over the limit: stop asking
      }
    }
  }));
  return { depth, complete };
}
