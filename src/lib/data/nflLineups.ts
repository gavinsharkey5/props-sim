/**
 * The NFL Lineups page: this week's games, and for each team who lines up at every spot on offense and defense and who is hurt.
 * Everything is ESPN's (schedule, depth charts, injuries) except how much each player plays and the offense and defense ranks, which are nflverse's.
 */
import { unstable_cache } from "next/cache";
import { espnTeams, fixAbbr, getJson, pool, type EspnTeam } from "./espn";
import { athleteId, backDate, fetchInjuries, shortInjury, type EspnInjury } from "./news";
import { nflverseCsv, playerIds } from "./snaps";
import { unitRanks, type UnitRanks } from "./unitRanks";
import { newestEntries } from "../paper/injuries";
import { kickoffWeather, type EspnVenue, type GameWeather } from "./weather";
import { isStar } from "../stars";
import type { Team } from "../types";

/** `log`: share of snaps in each game. `by`: snaps for each team this season. `opened`: teams whose first game he played QB in.
 * `snaps`: average share of his side's snaps in his last few games. `usual`: he has played at least half in a typical game this season. */
export interface Usage { snaps: number; usual: boolean; total: number; log?: Record<string, number>; by?: Record<string, number>; opened?: string[] }
/**
 * `string`: 1 for a starter, 2 or 3 (third or lower) for whoever is playing because the ones ahead of him are out.
 * A hurt player is a starter if he's a regular when healthy: he usually plays half the snaps, or is on the user's star list. Each team has one regular QB.
 * `star`: on the star list, at a position with props (some defenders share a star's name).
 */
export interface NflPlayer { id: string; name: string; status?: string; injury?: string; back?: string; snaps?: number; usual?: boolean; string?: 1 | 2 | 3; star?: boolean }
/** One position. `player` is the first one on the depth chart who can play; `missing` are regulars he fills in for; `next` is who comes in after him. */
export interface NflSpot { slot: string; pos: string; player?: NflPlayer; missing: NflPlayer[]; next?: NflPlayer }
/** `spots`: 11 on offense, 11 on defense (five defensive backs). `base`: the front seven player who sits for the fifth defensive back.
 * `te2` and `sits`: our estimate for two tight ends, since ESPN only lists three receivers: who comes in, and the receiver slot that goes out. */
export interface NflTeamLineup { team: Team; offense: NflSpot[]; defense: NflSpot[]; base?: NflSpot; te2?: NflSpot; sits?: string; injured: (NflPlayer & { pos: string; fill?: string; fillString?: 1 | 2 | 3 })[] }
export interface NflGame { id: string; start: string; state: "pre" | "in" | "post"; line?: string; total?: number; away: string; home: string; weather?: GameWeather }
/** `week`: "Week 17", or "Playoffs". `ranks`: overall offense and defense, by team; empty when they don't load. */
export interface NflBoard { week: string; games: NflGame[]; teams: Record<string, NflTeamLineup>; ranks?: Record<string, UnitRanks> }

interface Athlete { id: string; displayName: string; injuries?: { status?: string; date?: string }[] }
export interface NflDepth { depthchart?: { name?: string; positions?: Record<string, { position?: { abbreviation?: string }; athletes?: Athlete[] }> }[] }

export const isOut = (status?: string) => /^(Out|Injured Reserve|Suspension)$/.test(status ?? "");

const OFFENSE = ["wr1", "lt", "lg", "c", "rg", "rt", "te", "wr2", "wr3", "qb", "rb"];
const FRONT = ["lde", "ldt", "nt", "rdt", "rde", "wlb", "mlb", "lilb", "rilb", "slb"];
const BACK = ["lcb", "nb", "rcb", "ss", "fs"];
/** Who can come off the field for the fifth defensive back, likeliest first. Edge rushers and corners stay on. */
const SITS = ["slb", "nt", "wlb", "lilb", "rilb", "mlb"];
const LABEL: Record<string, string> = { wr1: "WR", wr2: "WR", wr3: "WR", lcb: "CB", rcb: "CB", ldt: "DT", rdt: "DT", lilb: "ILB", rilb: "ILB" };
const label = (slot: string) => LABEL[slot] ?? slot.toUpperCase();

const RECENT = 4;
/** Every player's usage this season by ESPN id. Special teams don't count. */
export function parseUsage(rows: Record<string, string>[], espnId: Record<string, string>): Record<string, Usage> {
  const games: Record<string, { day: string; pct: number; n: number; team: string }[]> = {}, first: Record<string, { day: string; ids: string[] }> = {};
  for (const r of rows) {
    const id = espnId[r.pfr_player_id], pct = Math.max(Number(r.offense_pct) || 0, Number(r.defense_pct) || 0);
    if (!id || r.game_type === "PRE") continue;
    const day = r.pfr_game_id ?? "", n = (Number(r.offense_snaps) || 0) + (Number(r.defense_snaps) || 0), team = r.team === "LA" ? "LAR" : r.team ?? "";
    (games[id] ??= []).push({ day, pct, n, team });
    if (r.position !== "QB" || !n) continue;
    if (!first[team] || day < first[team].day) first[team] = { day, ids: [] };
    if (day === first[team].day) first[team].ids.push(id);
  }
  return Object.fromEntries(Object.entries(games).map(([id, g]) => {
    const last = [...g].sort((a, b) => b.day.localeCompare(a.day)).slice(0, RECENT);
    const all = g.map((x) => x.pct).sort((a, b) => a - b), h = all.length >> 1;
    const mid = all.length % 2 ? all[h] : (all[h - 1] + all[h]) / 2;
    const by: Record<string, number> = {};
    for (const x of g) by[x.team] = (by[x.team] ?? 0) + x.n;
    const opened = Object.keys(first).filter((t) => first[t].ids.includes(id));
    return [id, { log: Object.fromEntries(g.map((x) => [x.day, x.pct])), by, ...(opened.length && { opened }), snaps: last.reduce((a, x) => a + x.pct, 0) / last.length, usual: mid >= 0.5, total: g.reduce((a, x) => a + x.n, 0) }];
  }));
}

const usage = (season: number) => unstable_cache(async () => {
  const [rows, ids] = await Promise.all([nflverseCsv(`snap_counts/snap_counts_${season}.csv`), playerIds()]);
  return parseUsage(rows, ids);
}, ["nfl-usage-v3", String(season)], { revalidate: 6 * 3600, tags: ["nflverse"] })();

/** Turns one team's depth chart into 11 on offense and 11 on defense. ESPN's own injury list is newer than the depth chart, but leaves out most of injured reserve. */
export function buildTeam(team: Team, depth: NflDepth, hurt: Map<string, EspnInjury>, use: Record<string, Usage>, now = Date.now()): NflTeamLineup {
  const slots: Record<string, { athletes: Athlete[] }> = {};
  for (const f of depth.depthchart ?? []) for (const [k, p] of Object.entries(f.positions ?? {})) slots[k] ??= { athletes: p.athletes ?? [] };
  const props = new Set(["qb", "rb", "fb", "wr1", "wr2", "wr3", "te"].flatMap((s) => slots[s]?.athletes.map((a) => a.id) ?? []));
  const read = (a: Athlete): NflPlayer => {
    const i = hurt.get(a.id), old = a.injuries?.[0], u = use[a.id];
    const status = i?.status ?? old?.status, injury = shortInjury(i?.details), back = backDate(i?.details?.returnDate, now);
    return { id: a.id, name: a.displayName, ...(props.has(a.id) && isStar("NFL", a.displayName) && { star: true }), ...(status && status !== "Active" && { status, ...(injury && { injury }), ...(back && { back }) }), ...(u && { snaps: u.snaps, usual: u.usual }) };
  };

  const played = (id: string) => (use[id]?.by ? use[id].by[team.abbr] ?? 0 : use[id]?.total ?? 0); // for this team
  // The regular QB opened the season and is out now; otherwise he's whoever has played the most, since an opener who is healthy but sits was replaced.
  const qbs = (slots.qb?.athletes ?? []).map(read), used = qbs.filter((p) => played(p.id));
  const most = (list: NflPlayer[]) => (list.length ? list.reduce((a, b) => (played(b.id) > played(a.id) ? b : a)) : undefined);
  const opener = most(used.filter((p) => use[p.id]?.opened?.includes(team.abbr))); // two play when the first gets hurt
  const topQb = isOut(opener?.status) ? opener : most(used);
  const isQb = new Set(qbs.map((p) => p.id));
  const regular = (p: NflPlayer) => (isQb.has(p.id) ? p.id === topQb?.id : !!p.usual || !!p.star);

  const nth = (ahead: number) => Math.min(3, ahead + 1) as 1 | 2 | 3;
  const fill = (order: string[]): NflSpot[] => {
    const here = order.filter((s) => slots[s]?.athletes.length);
    const lists = Object.fromEntries(here.map((s) => [s, slots[s].athletes.map(read)]));
    const taken = new Set<string>(), pick: Record<string, NflPlayer> = {};
    const take = (s: string, p?: NflPlayer) => { if (p) { pick[s] = p; taken.add(p.id); } };
    // a healthy first-stringer keeps his own spot before anyone covers a second one
    for (const s of here) if (!isOut(lists[s][0].status) && !taken.has(lists[s][0].id)) take(s, lists[s][0]);
    for (const s of here) if (!pick[s]) take(s, lists[s].find((p) => !isOut(p.status) && !taken.has(p.id)));
    const gone = new Set<string>(); // listed at two spots: show him once
    return here.map((s) => {
      const player = pick[s];
      const missing = lists[s].filter((p) => {
        if (!isOut(p.status) || !regular(p) || gone.has(p.id)) return false;
        gone.add(p.id);
        return true;
      }).sort((a, b) => played(b.id) - played(a.id)); // the main regular first
      for (const p of missing) p.string = 1;
      // Someone who was already playing half the snaps beside the hurt regular has his own job: teams use two tight ends, and linemen change spots. Your stars don't back anyone up.
      const ownJob = (m: NflPlayer) => {
        if (!player || !regular(player)) return false;
        if (player.star && !m.star) return true;
        const mine = use[player.id]?.log ?? {}, both = Object.entries(use[m.id]?.log ?? {}).filter(([, x]) => x >= 0.5).flatMap(([g]) => mine[g] ?? []);
        return both.length >= 2 && both.filter((x) => x >= 0.5).length > both.length / 2;
      };
      // ESPN moves hurt players down its list, so the regulars he fills in for count as ahead of him too
      if (player) player.string = nth(new Set([...lists[s].slice(0, lists[s].indexOf(player)), ...missing].filter((p) => !ownJob(p)).map((p) => p.id)).size);
      const next = lists[s].find((p) => p.id !== player?.id && !isOut(p.status) && !taken.has(p.id));
      return { slot: s, pos: label(s), ...(player && { player }), missing, ...(next && { next }) };
    });
  };

  const offense = fill(OFFENSE), all = fill([...FRONT, ...BACK]);
  // ESPN lists 12 on defense. Against three receivers the front seven gives one up: whoever plays the least there.
  const share = (s: NflSpot) => Math.max(s.player?.snaps ?? 0, ...s.missing.map((p) => p.snaps ?? 0));
  const base = all.length > 11 ? SITS.flatMap((k) => all.filter((s) => s.slot === k)).reduce<NflSpot | undefined>((a, b) => (a && share(a) <= share(b) ? a : b), undefined) : undefined;
  // Two tight ends: the healthy backup who plays the most comes in for the receiver who plays the least.
  const te = offense.find((s) => s.slot === "te"), onField = new Set(offense.map((s) => s.player?.id));
  const second = (slots.te?.athletes ?? []).map(read).filter((p) => !isOut(p.status) && !onField.has(p.id)).reduce<NflPlayer | undefined>((a, b) => (a && (a.snaps ?? 0) >= (b.snaps ?? 0) ? a : b), undefined);
  const wrs = ["wr3", "wr2", "wr1"].flatMap((k) => offense.filter((s) => s.slot === k));
  const sits = wrs.length === 3 ? wrs.reduce((a, b) => (share(b) < share(a) ? b : a)).slot : undefined;
  // a starter with his own job isn't filling in for the hurt tight end: the second one is
  const covers = te?.player?.string === 1 ? te.missing : [];
  const te2: NflSpot | undefined = te?.player && second && sits ? { slot: "te2", pos: "TE", player: { ...second, string: regular(second) ? 1 : 2 }, missing: covers } : undefined;

  const spots = [...offense, ...all], seen = new Set<string>(), injured: NflTeamLineup["injured"] = [];
  for (const [slot, { athletes }] of Object.entries(slots)) for (const a of athletes) {
    const p = read(a);
    if (!p.status || seen.has(p.id) || /^(h|pr|kr)$/.test(slot)) continue; // holders and returners are listed at their own position too
    seen.add(p.id);
    const own = spots.find((s) => s.player?.id === p.id);
    const string = own?.player?.string ?? (regular(p) || (!isOut(p.status) && athletes[0].id === p.id) ? 1 : undefined);
    if (string) p.string = string;
    const kicks = /^(pk|p|ls)$/.test(slot); // no snaps to show: they only play special teams
    if (kicks) { delete p.snaps; delete p.usual; }
    const fillIn = spots.find((s) => s.missing.some((m) => m.id === p.id) || (slot === "qb" && s.slot === "qb" && isOut(p.status)))?.player ?? (own?.next && { ...own.next, string: nth(own.player?.string ?? 1) });
    injured.push({ ...p, pos: slot === "pk" ? "K" : label(slot), ...(fillIn && { fill: fillIn.name, ...(fillIn.string && { fillString: fillIn.string }) }) });
  }
  return { team, offense, defense: all.filter((s) => s !== base), ...(base && { base }), ...(te2 && { te2, sits }), injured };
}

interface Scoreboard {
  week?: { number?: number }; season?: { year?: number; type?: number };
  events?: { id: string; date: string; status: { type: { state: NflGame["state"] } }; weather?: EspnVenue["weather"]; competitions: { venue?: { indoor?: boolean }; neutralSite?: boolean; competitors: { homeAway: string; team: { abbreviation: string }; records?: { summary: string }[] }[]; odds?: ({ details?: string; overUnder?: number } | null)[] }[] }[];
}

const SITE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";
/** A team whose depth chart doesn't load is left out. */
async function buildTeams(teams: EspnTeam[], list: EspnInjury[], season: number, records: Record<string, string> = {}): Promise<NflBoard["teams"]> {
  const [charts, use] = await Promise.all([
    pool(teams, 10, (t) => getJson<NflDepth>(`${SITE}/teams/${t.id}/depthcharts`, 900)),
    usage(season).catch((e) => { console.warn("NFL usage", e); return {} as Record<string, Usage>; }),
  ]);
  const hurt = new Map(newestEntries(list).flatMap((i) => { const id = athleteId(i.athlete ?? {}); return id ? [[id, i] as const] : []; }));
  const out: NflBoard["teams"] = {};
  teams.forEach((t, n) => {
    const depth = charts[n];
    if (depth?.depthchart?.length) out[t.abbr] = buildTeam({ id: `NFL-${t.abbr}`, sport: "NFL", abbr: t.abbr, name: t.name, color: t.color, record: records[t.abbr] ?? "", logo: t.logo }, depth, hurt, use);
  });
  return out;
}

/** ESPN ids of everyone with a purple S on Lineups. */
export const starterIds = (teams: NflTeamLineup[]) => new Set(teams.flatMap((t) => [...[...t.offense, ...t.defense, ...(t.base ? [t.base] : [])].flatMap((s) => [s.player, ...s.missing]), ...t.injured]).flatMap((p) => (p?.string === 1 ? [p.id] : [])));

/** The same for every team, teams off this week included, so the injury bar always agrees with Lineups. */
export async function nflStarters(list: EspnInjury[], season: number): Promise<Set<string>> {
  const ids = starterIds(Object.values(await buildTeams(await espnTeams("NFL"), list, season)));
  if (!ids.size) throw new Error("no NFL depth charts"); // don't save an empty answer
  return ids;
}

/** This week's board. Injuries are read fresh; depth charts are kept 15 minutes and usage 6 hours. Null when the schedule or every depth chart fails. */
export async function fetchNflBoard(): Promise<NflBoard | null> {
    const [sb, teams, list] = await Promise.all([getJson<Scoreboard>(`${SITE}/scoreboard`, 300), espnTeams("NFL"), fetchInjuries("NFL").catch((e) => { console.warn("ESPN injuries", e); return [] as EspnInjury[]; })]);
  if (!sb?.events || !teams.length) return null;
  const records: Record<string, string> = {};
  const games = await Promise.all(sb.events.map(async (e): Promise<NflGame> => {
    const c = e.competitions[0], odds = c.odds?.find((o) => o?.details);
    const side = (ha: string) => {
      const t = c.competitors.find((x) => x.homeAway === ha), abbr = fixAbbr("NFL", t?.team.abbreviation ?? "");
      records[abbr] = t?.records?.[0]?.summary ?? "";
      return abbr;
    };
    const away = side("away"), home = side("home"), state = e.status.type.state;
    const weather = state === "post" ? undefined : await kickoffWeather(home, e.date, { indoor: c.venue?.indoor, neutral: c.neutralSite, weather: e.weather });
    return { id: e.id, start: e.date, state, away, home, ...(weather && { weather }), ...(odds?.details && { line: odds.details }), ...(odds?.overUnder && { total: odds.overUnder }) };
  }));
  games.sort((a, b) => a.start.localeCompare(b.start));

  const season = sb.season?.year ?? new Date().getFullYear();
  const [out, ranks] = await Promise.all([
    buildTeams(teams.filter((t) => t.abbr in records), list, season, records),
    unitRanks(season).catch((e) => { console.warn("NFL unit ranks", e); return {}; }),
  ]);
  return Object.keys(out).length ? { week: sb.season?.type === 3 ? "Playoffs" : `Week ${sb.week?.number ?? ""}`.trim(), games, teams: out, ranks } : null;
}
