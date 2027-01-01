/** Anytime TD "Yes" bets: their own edge floor and the user's stake table (odds band x edge band). */
export const isAtdYes = (marketKey: string, side: string) => marketKey === "anytime_td" && side === "over";

interface StakeTable {
  edges: { from: number; label: string }[]; // edge columns, lowest first; from = where the column starts, in %
  rows: { max: number; label: string; stakes: number[] }[]; // odds rows: up to and including max
  longShot?: { from: number; stake: number; label: string }; // last row, last column: a bigger stake from this edge %
}

export const ATD_VERSIONS = {
  /** The original, used until 2027-01-01. */
  v1: {
    edges: [{ from: -Infinity, label: "1–10%" }, { from: 11, label: "11–14%" }, { from: 15, label: "15%+" }],
    rows: [
      { max: 275, label: "+100 to +275", stakes: [20, 25, 30] },
      { max: 450, label: "+276 to +450", stakes: [15, 20, 25] },
      { max: 800, label: "+451 to +800", stakes: [10, 15, 20] },
      { max: Infinity, label: "+801 and up", stakes: [7.5, 10, 12.5] },
    ],
    longShot: { from: 20, stake: 15, label: "$12.50–15" },
  },
  /** From 1,018 graded 2026 bets: +201 to +450 under 20% edge lost 21%, and edges only paid off from 20% up. */
  v2: {
    edges: [{ from: -Infinity, label: "Under 20%" }, { from: 20, label: "20%+" }],
    rows: [
      { max: 200, label: "Up to +200", stakes: [25, 30] },
      { max: 450, label: "+201 to +450", stakes: [10, 20] },
      { max: 800, label: "+451 to +800", stakes: [10, 20] },
      { max: 2000, label: "+801 to +2000", stakes: [7.5, 15] },
      { max: Infinity, label: "+2001 and up", stakes: [5, 5] },
    ],
  },
} satisfies Record<string, StakeTable>;
export type AtdVersion = keyof typeof ATD_VERSIONS;

/** The table the site uses. To go back, change this to "v1". */
export const ATD_VERSION: AtdVersion = "v2";
const table = (v: AtdVersion): StakeTable => ATD_VERSIONS[v];

/** Which cell of the stake table a bet falls in: [odds row, edge column]. Negative edges use the first column. */
export function atdCell(odds: number, edge: number, v: AtdVersion = ATD_VERSION): [number, number] {
  const t = table(v), pct = edge * 100;
  return [t.rows.findIndex((r) => odds <= r.max), t.edges.findLastIndex((c) => pct >= c.from)];
}

export function atdStake(odds: number, edge: number, v: AtdVersion = ATD_VERSION): number {
  const t = table(v), [i, j] = atdCell(odds, edge, v);
  if (t.longShot && i === t.rows.length - 1 && edge * 100 >= t.longShot.from) return t.longShot.stake;
  return t.rows[i].stakes[j];
}

/** The stake table in use, for display. */
const T = table(ATD_VERSION);
export const ATD_EDGE_BANDS = T.edges.map((c) => c.label);
export const ATD_TABLE: { odds: string; stakes: string[] }[] = T.rows.map((r, i) => ({
  odds: r.label,
  stakes: r.stakes.map((x, j) => (T.longShot && i === T.rows.length - 1 && j === r.stakes.length - 1 ? T.longShot.label : `$${x % 1 ? x.toFixed(2) : x}`)),
}));
