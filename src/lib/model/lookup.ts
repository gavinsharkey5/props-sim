import { nameKey, teamKey } from "./parse";
import type { MPlayer, MTeam, ModelData } from "./types";

export interface PlayerModel {
  p: MPlayer;
  team?: MTeam; // the player's team on the site (not the sheet's, which can be stale)
  opp?: MTeam;
  role: string; // WR1, WR2, TE1, RB1...
  /** What this OC's offenses have historically given this role. */
  usual?: { value: number; label: string };
}

const byName = new WeakMap<ModelData, Map<string, MPlayer[]>>();
function index(m: ModelData) {
  let ix = byName.get(m);
  if (!ix) {
    ix = new Map();
    for (const p of m.players) { const k = nameKey(p.name); ix.set(k, [...(ix.get(k) ?? []), p]); }
    byName.set(m, ix);
  }
  return ix;
}

export function findPlayer(m: ModelData, name: string, team?: string, pos?: string): MPlayer | undefined {
  const hits = index(m).get(nameKey(name)) ?? [];
  if (hits.length <= 1) return hits[0];
  const t = team ? teamKey(team) : "";
  return hits.find((p) => p.team === t && (!pos || p.pos === pos)) ?? hits.find((p) => !pos || p.pos === pos) ?? hits[0];
}

/** Depth role from talent among the model's players at that position on the same team. */
function roleOf(m: ModelData, p: MPlayer, team: string) {
  const mates = m.players.filter((x) => x.pos === p.pos && (x.team === team || x === p)).sort((a, b) => (b.talent ?? 0) - (a.talent ?? 0));
  return `${p.pos}${Math.max(1, mates.indexOf(p) + 1)}`;
}

export function playerModel(m: ModelData | null | undefined, name: string, teamAbbr: string, pos?: string, oppAbbr?: string): PlayerModel | null {
  if (!m) return null;
  const p = findPlayer(m, name, teamAbbr, pos);
  if (!p) return null;
  const t = teamKey(teamAbbr);
  const team = m.teams[t];
  const role = roleOf(m, p, t);
  let usual: PlayerModel["usual"];
  if (role === "WR1" && team?.pass?.wr1 != null) usual = { value: team.pass.wr1, label: "target share for WR1s" };
  else if (role === "TE1" && team?.pass?.te1 != null) usual = { value: team.pass.te1, label: "target share for TE1s" };
  else if (role === "RB1" && team?.rush?.leadShare != null) usual = { value: team.rush.leadShare, label: "carry share for lead backs" };
  return { p, team, opp: oppAbbr ? m.teams[teamKey(oppAbbr)] : undefined, role, usual };
}

export const pct = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${(v * 100).toFixed(d)}%`);
export const ord = (n: number | null | undefined) => (n == null ? "—" : `#${Math.round(n)}`);
/** 1 = best of 32: green top third, red bottom third. */
export const rankTone = (n: number | null | undefined, n32 = 32) => (n == null ? "text-dim" : n <= n32 / 3 ? "text-pos" : n > (2 * n32) / 3 ? "text-neg" : "text-fg");
