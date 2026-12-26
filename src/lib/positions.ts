import type { Sport } from "./types";

/** Position groups used for defense vs position. ESPN's NBA box scores only give G / F / C. */
export type PosGroup = "G" | "F" | "C" | "QB" | "RB" | "WR" | "TE";

const GROUPS: Record<Sport, PosGroup[]> = { NBA: ["G", "F", "C"], NFL: ["QB", "RB", "WR", "TE"], CFB: [] };
export const posGroupsFor = (sport: Sport): PosGroup[] => GROUPS[sport];

/** Full names, for "Recent guards vs CIN". */
export const POS_GROUP_LABEL: Record<PosGroup, string> = {
  G: "Guards", F: "Forwards", C: "Centers", QB: "Quarterbacks", RB: "Running backs", WR: "Wide receivers", TE: "Tight ends",
};

const FOOTBALL: Record<string, PosGroup> = { QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE" };

/**
 * Position used for pricing. A player we can't match to a roster has no position, and is priced as a
 * forward (NBA) or receiver (football).
 */
export const pricingPos = (sport: Sport, pos: string): string => pos || (sport === "NBA" ? "SF" : "WR");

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
