import type { Slate } from "@/lib/types";

/** A projections file made from each player's average over his last 10 games. */
export function last10Csv(slate: Pick<Slate, "logs" | "players" | "teams">): string {
  const keys = Array.from(new Set(Object.values(slate.logs).flatMap((l) => l.flatMap((g) => Object.keys(g.stats)))));
  const rows = Object.values(slate.players).map((p) => {
    const l10 = (slate.logs[p.id] ?? []).slice(-10);
    const row: Record<string, string | number> = { Player: p.name, Team: slate.teams[p.teamId]?.abbr ?? "", Pos: p.pos };
    if (l10.length) {
      const mins = l10.flatMap((g) => g.minutes ?? []);
      if (mins.length) row.Minutes = +(mins.reduce((a, m) => a + m, 0) / mins.length).toFixed(1);
      for (const k of keys) row[k] = +(l10.reduce((a, g) => a + (g.stats[k] ?? 0), 0) / l10.length).toFixed(2);
    }
    return row;
  });
  const cols = ["Player", "Team", "Pos", "Minutes", ...keys];
  return [cols.join(","), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? "")).join(","))].join("\n");
}
