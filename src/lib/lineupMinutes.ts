/** Projected minutes and the bench for the NBA Lineups page, from the projections file in use. */
import type { LineupTeam } from "./lineupBoard";
import { normName, teamAlias } from "./projections";
import type { ProjectionSet } from "@/store/app";

export interface FilePlayer { name: string; pos: string; min?: number }
export interface TeamMinutes { minutes: Record<string, number>; bench: FilePlayer[] }
type Row = { name: string; team: string; pos?: string; minutes?: number; values: Record<string, number> };

const etDay = (d: string | number) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** The rows of the file in use, only when it was uploaded today: yesterday's minutes say nothing about tonight. For a blend, its biggest part. */
export function todaysRows(id: string | null | undefined, sets: ProjectionSet[], now = Date.now(), depth = 0): Row[] {
  const s = sets.find((x) => x.id === id);
  if (!s || s.sample || depth > 3) return [];
  if (s.blend?.length) return todaysRows([...s.blend].sort((a, b) => b.weight - a.weight)[0].setId, sets, now, depth + 1);
  return etDay(s.createdAt) === etDay(now) ? s.rows : [];
}

const NICK: Record<string, string> = { bub: "carlton", gg: "gregory", bones: "nahshon" };
/** "Nic Claxton" and "Nicolas Claxton", "Bub Carrington" and "Carlton Carrington". Not Jalen and Jaylin Williams. */
function nickname(a: string, b: string): boolean {
  const [f1, ...l1] = normName(a).split(" "), [f2, ...l2] = normName(b).split(" ");
  return l1.length > 0 && l1.join(" ") === l2.join(" ") && (f1.startsWith(f2) || f2.startsWith(f1) || NICK[f1] === f2 || NICK[f2] === f1);
}

const size = (r: Row) => (r.values.pts ?? 0) + (r.values.reb ?? 0) + (r.values.ast ?? 0);

/** Minutes by the name the lineup uses, and everyone else the file projects for the team, most minutes first. Hurt players stay in their own list. */
export function teamMinutes(t: LineupTeam, all: Row[]): TeamMinutes {
  const left = new Set(all.filter((r) => { const a = teamAlias(r.team.toUpperCase()); return (a === "NO" ? "NOP" : a) === t.abbr; }));
  const minutes: Record<string, number> = {};
  const listed = [...new Set([...t.starters, ...t.sidelined].map((p) => p.name))];
  const take = (name: string, same: (r: Row) => boolean) => {
    const hits = [...left].filter(same);
    if (hits.length !== 1) return false;
    left.delete(hits[0]);
    if (hits[0].minutes) minutes[name] = hits[0].minutes;
    return true;
  };
  const rest = listed.filter((n) => !take(n, (r) => normName(r.name) === normName(n))); // exact names first
  for (const n of rest) take(n, (r) => nickname(r.name, n));
  const timed = [...left].some((r) => r.minutes) || Object.keys(minutes).length > 0;
  const bench = [...left].filter((r) => !timed || (r.minutes ?? 0) >= 1)
    .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0) || size(b) - size(a))
    .map((r): FilePlayer => ({ name: r.name, pos: (r.pos ?? "").split(/[-/]/)[0], ...(r.minutes && { min: r.minutes }) }));
  return { minutes, bench };
}
