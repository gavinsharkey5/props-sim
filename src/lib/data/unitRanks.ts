/**
 * Where each NFL offense and defense ranks overall this season, 1 = best of 32. Free, from nflverse's team stats.
 * Ranked by expected points added per play (passes, sacks and runs): how much each play helps the offense score, given down, distance and field position.
 * A defense is ranked by what it allows. Regular season only.
 */
import { unstable_cache } from "next/cache";
import { nflverseCsv } from "./snaps";

/** `all` is overall, then passes (sacks included) and runs by themselves. */
export interface UnitRank { all: number; pass: number; run: number }
export interface UnitRanks { off: UnitRank; def: UnitRank }

const TEAMS = 32;
const abbr = (t: string) => (t === "LA" ? "LAR" : t);

const KINDS = ["all", "pass", "run"] as const;
type Totals = Record<(typeof KINDS)[number], { epa: number; plays: number }>;

/** From one row per team per game. Empty until every team has played, so a rank is always out of 32. */
export function rankUnits(rows: Record<string, string>[]): Record<string, UnitRanks> {
  const off: Record<string, Totals> = {}, def: Record<string, Totals> = {};
  for (const r of rows) {
    if (r.season_type !== "REG" || !r.team || !r.opponent_team) continue;
    const n = (k: string) => Number(r[k]) || 0;
    const pass = { epa: n("passing_epa"), plays: n("attempts") + n("sacks_suffered") }, run = { epa: n("rushing_epa"), plays: n("carries") };
    const game: Totals = { all: { epa: pass.epa + run.epa, plays: pass.plays + run.plays }, pass, run };
    for (const [side, team] of [[off, r.team], [def, r.opponent_team]] as const) {
      const t = (side[abbr(team)] ??= { all: { epa: 0, plays: 0 }, pass: { epa: 0, plays: 0 }, run: { epa: 0, plays: 0 } });
      for (const k of KINDS) { t[k].epa += game[k].epa; t[k].plays += game[k].plays; }
    }
  }
  const teams = Object.keys(off).filter((t) => [off, def].every((side) => side[t] && KINDS.every((k) => side[t][k].plays)));
  if (teams.length < TEAMS) return {};
  const rank = (side: typeof off, best: 1 | -1) => {
    const order = Object.fromEntries(KINDS.map((k) => [k, [...teams].sort((a, b) => best * (side[b][k].epa / side[b][k].plays - side[a][k].epa / side[a][k].plays))])) as Record<keyof Totals, string[]>;
    return (t: string): UnitRank => ({ all: order.all.indexOf(t) + 1, pass: order.pass.indexOf(t) + 1, run: order.run.indexOf(t) + 1 });
  };
  const o = rank(off, 1), d = rank(def, -1);
  return Object.fromEntries(teams.map((t) => [t, { off: o(t), def: d(t) }]));
}

export const unitRanks = (season: number) => unstable_cache(async () => rankUnits(await nflverseCsv(`stats_team/stats_team_week_${season}.csv`)),
  ["nfl-unit-ranks-v2", String(season)], { revalidate: 6 * 3600, tags: ["nflverse"] })();
