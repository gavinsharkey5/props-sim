/** NBA position groups used for defense vs position (ESPN box scores only give G / F / C). */
export type PosGroup = "G" | "F" | "C";
export const POS_GROUPS: PosGroup[] = ["G", "F", "C"];
export const POS_GROUP_LABEL: Record<PosGroup, string> = { G: "Guards", F: "Forwards", C: "Centers" };

/** PG/SG -> G, SF/PF -> F, C -> C */
export function posGroup(pos: string): PosGroup {
  const p = pos.toUpperCase();
  if (p === "C" || p.startsWith("F-C") || p === "FC") return "C";
  if (p.includes("G")) return "G";
  return "F";
}
