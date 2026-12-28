import { normName } from "./projections";
import type { Sport } from "./types";

/** Position groups used for defense vs position. ESPN's NBA box scores only give G / F / C. */
export type PosGroup = "G" | "F" | "C" | "QB" | "RB" | "WR" | "TE";

const GROUPS: Record<Sport, PosGroup[]> = { NBA: ["G", "F", "C"], NFL: ["QB", "RB", "WR", "TE"], CFB: [] };
export const posGroupsFor = (sport: Sport): PosGroup[] => GROUPS[sport];

/** Full names, for hover text and screen readers. The page shows the abbreviation. */
export const POS_GROUP_LABEL: Record<PosGroup, string> = {
  G: "Guards", F: "Forwards", C: "Centers", QB: "Quarterbacks", RB: "Running backs", WR: "Wide receivers", TE: "Tight ends",
};

const FOOTBALL: Record<string, PosGroup> = { QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE" };

/**
 * Position used for pricing. A player we can't match to a roster has no position, and is priced as a
 * forward (NBA) or receiver (football).
 */
export const pricingPos = (sport: Sport, pos: string, filePos?: string, name = ""): string =>
  (sport === "NBA" ? NBA_POS_FIX[normName(name)] ?? unabatedNbaPos(filePos) : null) ?? (pos || (sport === "NBA" ? "SF" : "WR"));

/**
 * Players Unabated prices at a different position than its own projection file lists, by normalized name. Compared on
 * Dec 26, 2026. The Audit page shows when a player needs adding here, or no longer does.
 */
export const NBA_POS_FIX: Record<string, string> = {
  "julius randle": "F-C", // file: F
  "jordan goodwin": "G", // file: G-F
};

/** Whether two NBA positions get the same spreads: PG = G, SF = F, and F-C = C-F. */
export function samePricing(a: string, b: string): boolean {
  const key = (p: string) => [...new Set(p.toUpperCase().split(/[-/ ]/).map((x) => (x === "C" ? "C" : x.endsWith("G") ? "G" : "F")))].sort().join("");
  return key(a) === key(b);
}

/**
 * Unabated's own NBA position (G, F, C, G-F, F-C ...) when the projection file has one. ESPN lists many hybrids as a
 * plain guard or forward, which changes the spread. DFS-site positions (PG/SG) are ignored: they aren't Unabated's.
 */
function unabatedNbaPos(p?: string): string | null {
  const v = (p ?? "").trim().toUpperCase();
  return /^[GFC](-[GFC])?$/.test(v) ? v : null;
}

/**
 * NBA: PG/SG -> G, SF/PF -> F, C -> C (anything else -> F).
 * NFL: QB, RB (with FB), WR, TE; null for kickers, linemen and unknown positions. CFB: always null (no data yet).
 * Not the same as `posGroup` in sim.ts, which drives NBA pricing.
 */
export function posGroup(sport: Sport, pos: string): PosGroup | null {
  const p = pos.toUpperCase();
  if (!p) return null;
  if (sport !== "NBA") {
    const g = FOOTBALL[p];
    return g && GROUPS[sport].includes(g) ? g : null;
  }
  if (p === "C" || p.startsWith("F-C") || p === "FC") return "C";
  if (p.includes("G")) return "G";
  return "F";
}
