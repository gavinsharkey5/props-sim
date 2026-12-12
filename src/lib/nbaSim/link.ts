import { SITE_TO_SIM } from "./engine";
import { NBA_STATS, nbaSimPosition } from "./params";

/** Deep link into /simulator prefilled with a player's projections and (optionally) a market, line and book prices. */
export function simulatorHref(o: { name?: string; pos: string; values?: Record<string, number>; market?: string; line?: number; over?: number; under?: number }): string | null {
  if (!o.values) return null;
  const p = new URLSearchParams();
  p.set("pos", nbaSimPosition(o.pos));
  let any = false;
  for (const s of NBA_STATS) {
    const v = o.values[s];
    if (v != null && Number.isFinite(v)) { p.set(s, String(Math.round(v * 100) / 100)); any = true; }
  }
  if (!any) return null;
  const m = o.market ? SITE_TO_SIM[o.market] : undefined;
  if (m) {
    p.set("market", m);
    if (o.line != null) p.set("line", String(o.line));
    if (o.over != null) p.set("over", String(o.over));
    if (o.under != null) p.set("under", String(o.under));
  }
  if (o.name) p.set("name", o.name);
  return `/simulator?${p.toString()}`;
}
