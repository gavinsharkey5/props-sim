/**
 * ESPN public site API (unofficial, no key): teams, rosters, scoreboards and player game logs.
 * Responses are cached through Next's fetch cache so ESPN is hit rarely.
 */
import type { GameLog, Player, Sport, Team } from "../types";

export const PATH: Record<Sport, string> = { NBA: "basketball/nba", NFL: "football/nfl", CFB: "football/college-football" };

export async function getJson<T>(url: string, revalidate: number): Promise<T | null> {
  try {
    const r = await fetch(url, { next: { revalidate, tags: ["espn"] }, headers: { Accept: "application/json" } });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/** ESPN uses a few non-standard team codes; projection files (DFS sites, FantasyPros, Unabated) use these. */
const ABBR_FIX: Record<Sport, Record<string, string>> = {
  NBA: { SA: "SAS", NY: "NYK", WSH: "WAS", GS: "GSW", NO: "NOP", UTAH: "UTA" },
  NFL: { WSH: "WAS" },
  CFB: {},
};
export const fixAbbr = (sport: Sport, a: string) => ABBR_FIX[sport][a] ?? a;

/** ESPN gives UTC; a night game belongs to the day it was played in the US. */
export const easternDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
};

export interface EspnTeam { id: string; abbr: string; name: string; shortName: string; color: string; logo?: string }

export async function espnTeams(sport: Sport): Promise<EspnTeam[]> {
  type R = { sports: { leagues: { teams: { team: { id: string; abbreviation: string; displayName: string; shortDisplayName: string; color?: string; logos?: { href: string }[] } }[] }[] }[] };
  const d = await getJson<R>(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/teams?limit=1000`, 86400);
  const teams = d?.sports?.[0]?.leagues?.[0]?.teams ?? [];
  return teams.map(({ team: t }) => ({
    id: t.id, abbr: fixAbbr(sport, t.abbreviation), name: t.displayName, shortName: t.shortDisplayName,
    color: t.color ? `#${t.color}` : "#334155", logo: t.logos?.[0]?.href,
  }));
}

export interface EspnAthlete { id: string; name: string; pos: string; headshot?: string; teamId: string }

export async function espnRoster(sport: Sport, teamId: string): Promise<EspnAthlete[]> {
  type A = { id: string; fullName: string; position?: { abbreviation?: string }; headshot?: { href?: string } };
  type R = { athletes?: (A | { items: A[] })[] };
  const d = await getJson<R>(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/teams/${teamId}/roster?limit=300`, 43200); // without a limit ESPN stops at 100, and college teams have more
  const flat: A[] = (d?.athletes ?? []).flatMap((x) => ("items" in x ? x.items : [x as A]));
  return flat.map((a) => ({ id: a.id, name: a.fullName, pos: normPos(sport, a.position?.abbreviation ?? ""), headshot: a.headshot?.href, teamId }));
}

/** A team's players as ours, for the with/without filter. Football keeps the positions that share the ball. */
export async function teammatePool(sport: Sport, team: string): Promise<Player[]> {
  const t = (await espnTeams(sport)).find((x) => `${sport}-${x.abbr}` === team);
  if (!t) return [];
  return (await espnRoster(sport, t.id)).filter((a) => sport === "NBA" || ["QB", "RB", "FB", "WR", "TE"].includes(a.pos))
    .map((a) => ({ id: `${sport}-${a.id}`, sport, name: a.name, teamId: team, pos: a.pos, headshot: a.headshot }));
}

function normPos(sport: Sport, p: string): string {
  if (sport === "NBA") {
    if (p === "G") return "SG";
    if (p === "F") return "SF";
    return p;
  }
  if (["CB", "S", "FS", "SS", "DB"].includes(p)) return "DB";
  if (["DE", "DT", "NT", "DL", "EDGE"].includes(p)) return "DL";
  if (["LB", "OLB", "ILB", "MLB"].includes(p)) return "LB";
  if (["PK", "K"].includes(p)) return "K";
  return p;
}

export interface ScoreboardGame { espnId: string; date: string; state: "pre" | "in" | "post"; teams: { teamId: string; abbr: string; home: boolean; record?: string }[] }

export async function espnScoreboard(sport: Sport, yyyymmdd: string): Promise<ScoreboardGame[]> {
  type C = { team: { id: string; abbreviation: string }; homeAway: string; records?: { summary: string }[] };
  type R = { events?: { id: string; date: string; status: { type: { state: "pre" | "in" | "post" } }; competitions: { competitors: C[] }[] }[] };
  const extra = sport === "CFB" ? "&groups=80&limit=300" : "";
  const d = await getJson<R>(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/scoreboard?dates=${yyyymmdd}${extra}`, 900);
  return (d?.events ?? []).map((e) => ({
    espnId: e.id, date: e.date, state: e.status.type.state,
    teams: e.competitions[0].competitors.map((c) => ({ teamId: c.team.id, abbr: fixAbbr(sport, c.team.abbreviation), home: c.homeAway === "home", record: c.records?.[0]?.summary })),
  }));
}

/** ESPN stat names -> our stat keys. "made-attempted" pairs are split. */
const STAT_MAP: Record<string, string | [string, string]> = {
  // NBA
  "fieldGoalsMade-fieldGoalsAttempted": ["fgm_nba", "fga"],
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ["fg3m", "fg3a"],
  "freeThrowsMade-freeThrowsAttempted": ["ftm", "fta"],
  totalRebounds: "reb", assists: "ast", blocks: "blk", steals: "stl", turnovers: "tov", points: "pts",
  // football
  completions: "pass_cmp", passingAttempts: "pass_att", passingYards: "pass_yds", passingTouchdowns: "pass_td",
  interceptions: "pass_int", longPassing: "pass_long", rushingAttempts: "rush_att", rushingYards: "rush_yds",
  rushingTouchdowns: "rush_td", longRushing: "rush_long", receptions: "rec", receivingYards: "rec_yds",
  receivingTouchdowns: "rec_td", longReception: "rec_long", totalTackles: "tkl_ast",
  totalKickingPoints: "kick_pts", "fieldGoalsMade-fieldGoalAttempts": ["fgm", "fga_k"],
};

function num(s: string | undefined): number {
  const x = parseFloat(String(s ?? "").replace(/[^0-9.\-]/g, ""));
  return isFinite(x) ? x : 0;
}

type RawGameLog = {
  filters?: { name: string; value?: string; options?: { value: string }[] }[];
  names?: string[];
  events?: Record<string, { gameDate: string; atVs: string; opponent: { id: string }; team?: { abbreviation?: string } }>;
  seasonTypes?: { displayName: string; categories?: { events?: { eventId: string; stats: string[] }[] }[] }[];
};
type ToOurs = (espnTeamId: string) => string | null;

const rawGameLog = (sport: Sport, athleteId: string, season?: number, revalidate = 21600) =>
  getJson<RawGameLog>(`https://site.web.api.espn.com/apis/common/v3/sports/${PATH[sport]}/athletes/${athleteId}/gamelog${season ? `?season=${season}` : ""}`, revalidate);

/** A player's game logs for one season (the current one unless given), oldest first. */
export async function espnGameLog(sport: Sport, athleteId: string, teamIdToOurs: ToOurs, season?: number): Promise<GameLog[]> {
  const d = await rawGameLog(sport, athleteId, season);
  return d ? parseGameLog(d, teamIdToOurs) : [];
}

/**
 * Every game of a player's career against one team, oldest first, whichever team he was on. `missing` lists
 * seasons ESPN didn't return, so a gap is never passed off as the full history. Null when nothing loaded.
 */
export async function espnCareerVs(sport: Sport, athleteId: string, oppId: string): Promise<{ games: GameLog[]; missing: number[] } | null> {
  const [teams, cur] = await Promise.all([espnTeams(sport), rawGameLog(sport, athleteId)]);
  const opp = teams.find((t) => `${sport}-${t.abbr}` === oppId);
  const seasons = cur?.filters?.find((f) => f.name === "season");
  if (!opp || !cur) return null;
  if (!seasons?.options?.length) return { games: [], missing: [] }; // hasn't played a game yet
  const toOurs: ToOurs = (id) => (id === opp.id ? oppId : null);
  const missing: number[] = [];
  // finished seasons don't change, so they're kept for a month
  const past = seasons.options.map((o) => Number(o.value)).filter((y) => y && String(y) !== seasons.value);
  const logs = await pool(past, 8, async (y) => {
    const d = (await rawGameLog(sport, athleteId, y, 30 * 86400)) ?? (await rawGameLog(sport, athleteId, y, 30 * 86400));
    if (!d) missing.push(y);
    return d ? parseGameLog(d, toOurs) : [];
  });
  return { games: [...logs.flat(), ...parseGameLog(cur, toOurs)].sort((a, b) => a.date.localeCompare(b.date)), missing: missing.sort() };
}

export interface PlayerLog { player: Player; teams: Record<string, Team>; logs: GameLog[]; missing: boolean }

/**
 * One player's games from this season and last, for anyone who isn't on today's slate. `teams` holds his own team and
 * every opponent. `missing`: a season didn't load. Null when nothing loaded.
 */
export async function espnPlayerLog(sport: Sport, athleteId: string, lastSeason: number): Promise<PlayerLog | null> {
  type A = { athlete?: { displayName: string; position?: { abbreviation?: string }; headshot?: { href?: string }; team?: { id: string } } };
  const [espn, info, prev, cur] = await Promise.all([
    espnTeams(sport), getJson<A>(`https://site.web.api.espn.com/apis/common/v3/sports/${PATH[sport]}/athletes/${athleteId}`, 43200),
    rawGameLog(sport, athleteId, lastSeason), rawGameLog(sport, athleteId),
  ]);
  if (!info?.athlete || !espn.length || (!prev && !cur)) return null;
  const { displayName: name, position, headshot, team } = info.athlete;
  const teams: Record<string, Team> = {};
  const toOurs: ToOurs = (espnId) => {
    const t = espn.find((x) => x.id === espnId);
    if (!t) return null;
    const id = `${sport}-${t.abbr}`;
    teams[id] ??= { id, sport, abbr: t.abbr, name: t.name, color: t.color, logo: t.logo, record: "" };
    return id;
  };
  const byDate = new Map([prev, cur].flatMap((d) => (d ? parseGameLog(d, toOurs) : [])).map((g) => [g.date, g]));
  const player: Player = { id: `${sport}-${athleteId}`, sport, name, teamId: (team && toOurs(team.id)) ?? "", pos: normPos(sport, position?.abbreviation ?? ""), headshot: headshot?.href };
  return { player, teams, logs: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)), missing: !prev || !cur };
}

export function parseGameLog(d: RawGameLog, teamIdToOurs: ToOurs): GameLog[] {
  if (!d.names || !d.events) return [];
  const names = d.names;
  const out: GameLog[] = [];
  for (const st of d.seasonTypes ?? []) {
    if (/preseason/i.test(st.displayName)) continue;
    const yr = parseInt(st.displayName.match(/(\d{4})(?:-\d{2})?/)?.[1] ?? "0");
    const seasonYear = st.displayName.match(/\d{4}-(\d{2})/) ? yr : yr; // "2026-27" -> 2026, "2026" -> 2026
    for (const cat of st.categories ?? []) {
      for (const g of cat.events ?? []) {
        const ev = d.events[g.eventId];
        if (!ev) continue;
        const stats: Record<string, number> = {};
        let minutes: number | undefined;
        g.stats.forEach((v, i) => {
          const n = names[i];
          if (n === "minutes") { minutes = num(v); return; }
          if (n === "sacks" && names.includes("passingAttempts")) return; // QB sacks taken, not defensive sacks
          const m = STAT_MAP[n] ?? (n === "sacks" ? "sacks" : undefined);
          if (!m) return;
          if (Array.isArray(m)) {
            const [a, b] = String(v).split("-");
            stats[m[0]] = num(a);
            stats[m[1]] = num(b);
          } else stats[m] = num(v);
        });
        const opp = teamIdToOurs(ev.opponent.id);
        if (!opp) continue;
        const sport = opp.split("-")[0] as Sport, own = ev.team?.abbreviation;
        out.push({ date: easternDate(ev.gameDate), season: seasonYear, oppId: opp, home: ev.atVs !== "@", minutes, stats, teamId: own ? `${sport}-${fixAbbr(sport, own)}` : undefined });
      }
    }
  }
  // de-duplicate by date (a game can appear in several categories for football)
  const byDate = new Map<string, GameLog>();
  for (const g of out) {
    const cur = byDate.get(g.date);
    if (cur) Object.assign(cur.stats, g.stats);
    else byDate.set(g.date, g);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Run async tasks with limited concurrency. */
export async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}
