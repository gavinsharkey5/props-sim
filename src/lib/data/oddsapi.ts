/**
 * Live data: player props from The Odds API (sportsbooks + Kalshi/Polymarket US), teams/rosters/game logs from ESPN.
 *
 * Credits: an event-odds call costs (unique markets returned) x (regions). We request 12 books with the
 * `bookmakers` parameter, which counts as TWO regions (every 10 books = 1 region; the user chose to add Novig and ProphetX), and cache responses (ODDS_TTL_MIN, default 60 min).
 * The /events list and /sports calls are free.
 */
import { revalidateTag } from "next/cache";
import { archiveEnabled, readJson, writeJson } from "../archive/server";
import { normName, matchPlayer } from "../projections";
import { MARKET_BY_KEY, belowMinLine } from "../markets";
import { americanToProb } from "../odds";
import type { BookPrice, Game, GameLog, Player, Prop, Sport, Team } from "../types";
import type { DataProvider, OddsMeta, SlateBase } from "./provider";
import { addSnaps, nflSnaps } from "./snaps";
import { defenseSupported, leagueDefense } from "./defense";
import { espnGameLog, espnRoster, espnScoreboard, espnTeams, pool, type EspnTeam } from "./espn";

const SPORT_KEY: Record<Sport, string> = { NBA: "basketball_nba", NFL: "americanfootball_nfl", CFB: "americanfootball_ncaaf" };

/** Odds API bookmaker key -> our book key. 12 books = 2 regions of credit cost (10 would be 1). */
const BOOKS: Record<string, string> = {
  draftkings: "draftkings", fanduel: "fanduel", betmgm: "betmgm", williamhill_us: "caesars", betrivers: "betrivers",
  fanatics: "fanatics", espnbet: "thescore", hardrockbet: "hardrock", kalshi: "kalshi", polymarket_us: "polymarket",
  novig: "novig", prophetx: "prophetx",
};

/** Odds API market -> [our market key, is alternate]. */
const NBA_MARKETS: Record<string, [string, boolean]> = {
  player_points: ["pts", false], player_rebounds: ["reb", false], player_assists: ["ast", false], player_threes: ["fg3m", false],
  player_points_rebounds_assists: ["pra", false], player_points_rebounds: ["pr", false], player_points_assists: ["pa", false],
  player_rebounds_assists: ["ra", false], player_blocks: ["blk", false], player_steals: ["stl", false],
  player_blocks_steals: ["sb", false], player_turnovers: ["tov", false], player_double_double: ["dd", false],
  player_triple_double: ["td", false],
  player_points_alternate: ["pts", true], player_rebounds_alternate: ["reb", true], player_assists_alternate: ["ast", true],
  player_threes_alternate: ["fg3m", true], player_points_rebounds_assists_alternate: ["pra", true],
  player_points_rebounds_alternate: ["pr", true], player_points_assists_alternate: ["pa", true],
  player_rebounds_assists_alternate: ["ra", true],
};
const FB_MARKETS: Record<string, [string, boolean]> = {
  player_pass_yds: ["pass_yds", false], player_pass_tds: ["pass_td", false], player_pass_attempts: ["pass_att", false],
  player_pass_completions: ["pass_cmp", false], player_pass_interceptions: ["pass_int", false],
  player_pass_longest_completion: ["pass_long", false], player_rush_yds: ["rush_yds", false],
  player_rush_attempts: ["rush_att", false], player_rush_longest: ["rush_long", false], player_reception_yds: ["rec_yds", false],
  player_receptions: ["rec", false], player_reception_longest: ["rec_long", false], player_rush_reception_yds: ["rush_rec_yds", false],
  player_pass_rush_yds: ["pass_rush_yds", false], player_anytime_td: ["anytime_td", false], player_1st_td: ["first_td", false],
  player_kicking_points: ["kick_pts", false], player_field_goals: ["fgm", false],
  player_pass_yds_alternate: ["pass_yds", true], player_rush_yds_alternate: ["rush_yds", true],
  player_reception_yds_alternate: ["rec_yds", true], player_receptions_alternate: ["rec", true],
  player_rush_reception_yds_alternate: ["rush_rec_yds", true], player_pass_tds_alternate: ["pass_td", true],
};
const MARKETS: Record<Sport, Record<string, [string, boolean]>> = { NBA: NBA_MARKETS, NFL: FB_MARKETS, CFB: FB_MARKETS };

/**
 * Prediction-market taker fees, added to the quoted price so it reflects what you actually pay
 * (matches Unabated). Kalshi publishes fee = 0.07 x P x (1-P) per contract; Polymarket US fitted at 0.06.
 */
const EXCHANGE_FEE: Record<string, number> = { kalshi: 0.07, polymarket: 0.06 };
function withFee(book: string, american: number): number {
  const rate = EXCHANGE_FEE[book];
  if (!rate) return american;
  const p = american > 0 ? 100 / (american + 100) : -american / (-american + 100);
  const q = Math.min(0.995, p + rate * p * (1 - p));
  return Math.round(q >= 0.5 ? (-100 * q) / (1 - q) : (100 * (1 - q)) / q);
}

const TTL = () => Math.max(5, Number(process.env.ODDS_TTL_MIN ?? 60)) * 60;
const HORIZON_H = 36; // only games starting within this many hours

interface OaOutcome { name: string; description?: string; price: number; point?: number; link?: string | null; bet_limit?: number | null }
interface OaEvent { id: string; commence_time: string; home_team: string; away_team: string }
interface OaEventOdds extends OaEvent {
  bookmakers: { key: string; last_update: string; markets: { key: string; last_update?: string; outcomes: OaOutcome[] }[] }[];
}

let lastMeta: OddsMeta = {};

async function oa<T>(path: string, revalidate: number, tag: string): Promise<T | null> {
  const key = process.env.ODDS_API_KEY;
  if (!key) return null;
  // revalidate 0 = always fetch (the event-odds responses are over Next's 2MB fetch-cache limit; the built slate is cached in Blob instead)
  const r = await fetch(`https://api.the-odds-api.com${path}`, revalidate > 0 ? { headers: { "x-api-key": key }, next: { revalidate, tags: [tag, "odds"] } } : { headers: { "x-api-key": key }, cache: "no-store" });
  const rem = r.headers.get("x-requests-remaining");
  if (rem != null) lastMeta = { ...lastMeta, creditsRemaining: Number(rem), creditsUsed: Number(r.headers.get("x-requests-used") ?? 0) };
  if (!r.ok) {
    lastMeta = { ...lastMeta, error: `Odds API ${r.status}` };
    console.warn(`Odds API ${r.status} for ${path.split("?")[0]}`);
    return null;
  }
  return (await r.json()) as T;
}

// ---------- team matching ----------
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function findTeam(teams: EspnTeam[], oddsName: string): EspnTeam | undefined {
  const k = nameKey(oddsName);
  return (
    teams.find((t) => nameKey(t.name) === k) ??
    teams.find((t) => k.startsWith(nameKey(t.shortName)) || nameKey(t.name).startsWith(k)) ??
    teams.find((t) => k.includes(nameKey(t.shortName)))
  );
}
const ourTeamId = (sport: Sport, t: EspnTeam) => `${sport}-${t.abbr}`;

/** ESPN's `season` value for last season: NBA seasons are named by end year, football by start year. */
function lastSeasonEspn(sport: Sport, now = new Date()) {
  const y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
  if (sport === "NBA") return (m >= 8 ? y + 1 : y) - 1;
  return (m >= 3 ? y : y - 1) - 1;
}

// ---------- core build (cached per process for a short time on top of the fetch cache) ----------
interface Built {
  slate: SlateBase; props: Prop[];
  builtAt: number; // last full-slate pull (drives the hourly schedule)
  lastPull?: number; // last pull of any kind, incl. pre-tip game refreshes (shown as "Prices as of")
  gameAt?: Record<string, number>; // per game: when its props were last pulled
  meta?: OddsMeta;
  /** true only when the build really found an empty slate (no events in the window), not a failed lookup */
  trulyEmpty?: boolean;
}
/** Games starting within this window get their props re-pulled every PRE_TIP_MIN minutes.
 *  NFL opens 3 hours out: late markets (inactives, new rush/rec props) post in that stretch. */
const PRE_TIP_WINDOW_MIN: Record<Sport, number> = { NBA: 60, CFB: 60, NFL: Math.max(60, Number(process.env.ODDS_PRE_TIP_WINDOW_NFL ?? 180)) };
const PRE_TIP_SPORTS: Sport[] = ["NBA", "CFB", "NFL"];
const PRE_TIP_MIN = () => Math.max(5, Number(process.env.ODDS_PRE_TIP_MIN ?? 15));
const memo = new Map<Sport, Promise<Built>>();

async function build(sport: Sport, only?: Set<string>): Promise<Built> {
  const tag = `odds-${sport}`;
  const espn = await espnTeams(sport);
  const eventsRaw = await oa<OaEvent[]>(`/v4/sports/${SPORT_KEY[sport]}/events`, TTL(), tag);
  const events = eventsRaw ?? [];
  const now = Date.now();
  const upcoming = events.filter((e) => {
    const t = new Date(e.commence_time).getTime();
    return t > now - 10 * 60000 && t < now + HORIZON_H * 3600000 && (!only || only.has(e.id));
  });

  // spreads/totals for the slate (cheap: 2 markets x 1 book group per call)
  type Lines = (OaEvent & { bookmakers: { key: string; markets: { key: string; outcomes: OaOutcome[] }[] }[] })[];
  const lines = upcoming.length
    ? (await oa<Lines>(`/v4/sports/${SPORT_KEY[sport]}/odds?markets=spreads,totals&bookmakers=draftkings,fanduel&oddsFormat=american`, TTL(), tag)) ?? []
    : [];

  const teams: Record<string, Team> = {};
  const games: Game[] = [];
  const evTeams = new Map<string, { home: EspnTeam; away: EspnTeam }>();
  for (const e of upcoming) {
    const home = findTeam(espn, e.home_team), away = findTeam(espn, e.away_team);
    if (!home || !away) continue;
    evTeams.set(e.id, { home, away });
    for (const t of [home, away]) {
      teams[ourTeamId(sport, t)] ??= { id: ourTeamId(sport, t), sport, abbr: t.abbr, name: t.name, color: t.color, logo: t.logo, record: "" };
    }
    const l = lines.find((x) => x.id === e.id);
    const bm = l?.bookmakers?.[0];
    const spread = bm?.markets.find((m) => m.key === "spreads")?.outcomes.find((o) => o.name === e.home_team)?.point ?? 0;
    const total = bm?.markets.find((m) => m.key === "totals")?.outcomes[0]?.point ?? 0;
    games.push({ id: `${sport}-${e.id}`, sport, homeId: ourTeamId(sport, home), awayId: ourTeamId(sport, away), start: e.commence_time, spread, total, status: "pregame" });
  }

  // records from ESPN scoreboards for the slate's dates
  const dates = Array.from(new Set(upcoming.map((e) => e.commence_time.slice(0, 10).replace(/-/g, ""))));
  for (const sb of await Promise.all(dates.map((d) => espnScoreboard(sport, d)))) {
    for (const g of sb) for (const t of g.teams) {
      const ours = Object.values(teams).find((x) => x.abbr === t.abbr);
      if (ours && t.record) ours.record = t.record;
    }
  }

  // player props per event (the credit-costing calls)
  const mk = MARKETS[sport];
  const marketParam = Object.keys(mk).join(",");
  const bookParam = Object.keys(BOOKS).join(",");
  const odds = await pool(upcoming.filter((e) => evTeams.has(e.id)), 4, (e) =>
    oa<OaEventOdds>(`/v4/sports/${SPORT_KEY[sport]}/events/${e.id}/odds?bookmakers=${bookParam}&markets=${marketParam}&oddsFormat=american&includeLinks=true&includeBetLimits=true`, 0, tag),
  );

  // rosters for team assignment / headshots
  const espnIds = Array.from(new Set([...evTeams.values()].flatMap((x) => [x.home.id, x.away.id])));
  const rosters = (await pool(espnIds, 6, (id) => espnRoster(sport, id))).flat();
  const rosterPlayers: Player[] = rosters.map((a) => {
    const t = espn.find((x) => x.id === a.teamId)!;
    return { id: `${sport}-${a.id}`, sport, name: a.name, teamId: ourTeamId(sport, t), pos: a.pos, headshot: a.headshot };
  });
  const espnAthleteId = new Map(rosters.map((a) => [`${sport}-${a.id}`, a.id]));

  const players: Record<string, Player> = {};
  const props: Prop[] = [];
  const nameCache = new Map<string, string | null>();

  odds.forEach((ev, i) => {
    if (!ev) return;
    const e = upcoming.filter((x) => evTeams.has(x.id))[i];
    const { home, away } = evTeams.get(e.id)!;
    const gameId = `${sport}-${e.id}`;
    const gameTeams = new Set([ourTeamId(sport, home), ourTeamId(sport, away)]);
    const candidates = rosterPlayers.filter((p) => gameTeams.has(p.teamId));

    const resolve = (name: string): string | null => {
      const ck = `${e.id}|${name}`;
      if (nameCache.has(ck)) return nameCache.get(ck)!;
      const m = matchPlayer(name, undefined, candidates, teams, {});
      let id = m.playerId;
      if (!id) {
        // unknown to ESPN roster: keep the prop, attach to the home team. No position: a guess would show a false defense rank
        id = `${sport}-x-${normName(name).replace(/ /g, "-")}`;
        players[id] ??= { id, sport, name, teamId: ourTeamId(sport, home), pos: "" };
      } else {
        players[id] ??= candidates.find((p) => p.id === id)!;
      }
      nameCache.set(ck, id);
      return id;
    };

    // group quotes: key = player|market|line
    type Q = { main: Map<string, BookPrice>; alt: Map<string, BookPrice> };
    const quotes = new Map<string, Q>();
    for (const bm of ev.bookmakers) {
      const book = BOOKS[bm.key];
      if (!book) continue;
      for (const m of bm.markets) {
        const def = mk[m.key];
        if (!def) continue;
        const [market, isAlt] = def;
        const binary = MARKET_BY_KEY[market]?.binary;
        for (const o of m.outcomes) {
          if (!o.description || o.price <= -10000) continue; // exchanges post placeholder asks like -99900 with no size
          const pid = resolve(o.description);
          if (!pid) continue;
          const line = binary ? 0.5 : o.point;
          if (line == null || belowMinLine(market, line)) continue;
          const k = `${pid}|${market}|${line}`;
          let q = quotes.get(k);
          if (!q) quotes.set(k, (q = { main: new Map(), alt: new Map() }));
          const slot = isAlt ? q.alt : q.main;
          const bp = slot.get(book) ?? { book, line, over: null, under: null, updated: m.last_update ?? bm.last_update };
          const isOver = o.name === "Over" || o.name === "Yes";
          const price = withFee(book, o.price);
          // exchanges (ProphetX) list several price levels per side: keep the best
          const better = (cur: number | null) => cur == null || price > cur;
          if (isOver) { if (better(bp.over)) { bp.over = price; bp.overLink = o.link ?? undefined; } } else if (better(bp.under)) { bp.under = price; bp.underLink = o.link ?? undefined; }
          if (o.bet_limit != null) bp.liquidity = Math.max(bp.liquidity ?? 0, o.bet_limit);
          slot.set(book, bp);
        }
      }
    }

    // main line per player/market = most-quoted line among main-market quotes
    const byPM = new Map<string, { line: number; n: number }[]>();
    for (const [k, q] of quotes) {
      const [pid, market, line] = k.split("|");
      if (!q.main.size) continue;
      const arr = byPM.get(`${pid}|${market}`) ?? [];
      arr.push({ line: Number(line), n: q.main.size });
      byPM.set(`${pid}|${market}`, arr);
    }
    const mainLine = new Map<string, number>();
    for (const [k, arr] of byPM) mainLine.set(k, arr.sort((a, b) => b.n - a.n || a.line - b.line)[0].line);
    // alt-ladder-only markets (no main market posted): the rung nearest even odds stands in as the main line,
    // so the other rungs are treated as alts instead of each becoming its own "main" prop
    const ladder = new Map<string, { line: number; gap: number; n: number }[]>();
    for (const [k, q] of quotes) {
      const [pid, market, line] = k.split("|");
      const pm = `${pid}|${market}`;
      if (mainLine.has(pm) || !q.alt.size) continue;
      const ps = [...q.alt.values()].filter((b) => b.over != null).map((b) => americanToProb(b.over!));
      if (!ps.length) continue;
      const gap = Math.abs(ps.reduce((x, y) => x + y, 0) / ps.length - 0.5);
      ladder.set(pm, [...(ladder.get(pm) ?? []), { line: Number(line), gap, n: q.alt.size }]);
    }
    const ladderMain = new Map<string, number>();
    for (const [k, arr] of ladder) ladderMain.set(k, arr.sort((a, b) => a.gap - b.gap || b.n - a.n)[0].line);

    const mainProps = new Map<string, Prop>();
    for (const [k, q] of quotes) {
      const [pid, market, l] = k.split("|");
      const line = Number(l);
      const pm = `${pid}|${market}`;
      const ml = mainLine.get(pm);
      if (ml != null && q.main.size) {
        // all main-market quotes (even at other lines) go on the main prop
        let p = mainProps.get(pm);
        if (!p) {
          p = { id: `${pid}:${market}:${ml}`, playerId: pid, gameId, market, line: ml, alt: false, books: [] };
          mainProps.set(pm, p);
        }
        for (const bp of q.main.values()) p.books.push(bp);
      }
      if (q.alt.size) {
        if (ml === line) {
          const p = mainProps.get(pm);
          // alt-ladder quotes at the main line fill books missing from the main market
          if (p) { for (const bp of q.alt.values()) if (!p.books.some((b) => b.book === bp.book)) p.books.push({ ...bp, altFill: true }); continue; }
        }
        const isAltLine = ml != null || (ladderMain.has(pm) && ladderMain.get(pm) !== line);
        props.push({ id: `${pid}:${market}:${line}`, playerId: pid, gameId, market, line, alt: isAltLine, books: [...q.alt.values()] });
      }
    }
    props.push(...mainProps.values());
  });

  // merge duplicate ids (an alt-only market with no main line can collide with a later main prop)
  const byId = new Map<string, Prop>();
  for (const p of props) {
    const cur = byId.get(p.id);
    if (!cur) byId.set(p.id, p);
    else for (const b of p.books) if (!cur.books.some((x) => x.book === b.book && x.line === b.line)) cur.books.push(b);
  }

  // game logs for players with props
  const teamByEspn = new Map(espn.map((t) => [t.id, ourTeamId(sport, t)]));
  const toOurs = (espnTeamId: string) => {
    const id = teamByEspn.get(espnTeamId);
    if (!id) return null;
    if (!teams[id]) {
      const t = espn.find((x) => x.id === espnTeamId)!;
      teams[id] = { id, sport, abbr: t.abbr, name: t.name, color: t.color, logo: t.logo, record: "" };
    }
    return id;
  };
  const logs: Record<string, GameLog[]> = {};
  const withLogs = Object.keys(players).filter((id) => espnAthleteId.has(id));
  const lastSeasonParam = lastSeasonEspn(sport);
  await pool(withLogs, 10, async (id) => {
    const [prev, cur] = await Promise.all([
      espnGameLog(sport, espnAthleteId.get(id)!, toOurs, lastSeasonParam),
      espnGameLog(sport, espnAthleteId.get(id)!, toOurs),
    ]);
    const byDate = new Map(prev.map((g) => [g.date, g]));
    for (const g of cur) byDate.set(g.date, g);
    logs[id] = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  });
  for (const id of Object.keys(players)) logs[id] ??= [];

  const currentSeason = Math.max(0, ...Object.values(logs).flatMap((l) => l.map((g) => g.season)));
  const slate: SlateBase = {
    sport, updatedAt: new Date().toISOString(), teams, games: games.filter((g) => [...byId.values()].some((p) => p.gameId === g.id) || true),
    players, logs, dvp: {}, allowed: {} /* filled by withDefense */, dvpTeams: sport === "CFB" ? 134 : sport === "NFL" ? 32 : 30, currentSeason,
  };
  const at = Date.now();
  // an empty slate is real only if the events call worked, ESPN teams loaded, and no event fell in the window
  const trulyEmpty = eventsRaw != null && espn.length > 0 && upcoming.length === 0;
  return { slate, props: [...byId.values()], builtAt: at, lastPull: at, gameAt: Object.fromEntries(games.map((g) => [g.id, at])), meta: { ...lastMeta }, trulyEmpty };
}

/** Games tipping off within the pre-tip window whose props are older than the pre-tip interval. */
function preTipDue(b: Built, now = Date.now()): string[] {
  if (!PRE_TIP_SPORTS.includes(b.slate.sport)) return [];
  const win = PRE_TIP_WINDOW_MIN[b.slate.sport];
  return b.slate.games
    .filter((g) => {
      const t = new Date(g.start).getTime();
      if (t <= now || t > now + win * 60000) return false;
      return now - (b.gameAt?.[g.id] ?? b.builtAt) >= PRE_TIP_MIN() * 60000;
    })
    .map((g) => g.id);
}

/** Re-pull only the given games and splice them into the existing build. */
async function refreshGames(sport: Sport, old: Built, gameIds: string[]): Promise<Built> {
  const ids = new Set(gameIds);
  const part = await build(sport, new Set(gameIds.map((g) => g.slice(sport.length + 1))));
  if (!part.props.length) return { ...old, gameAt: { ...old.gameAt, ...Object.fromEntries(gameIds.map((g) => [g, Date.now()])) } }; // failed: try again next interval
  const at = Date.now();
  return {
    ...old,
    props: [...old.props.filter((p) => !ids.has(p.gameId)), ...part.props],
    slate: {
      ...old.slate,
      games: old.slate.games.map((g) => part.slate.games.find((x) => x.id === g.id) ?? g),
      players: { ...old.slate.players, ...part.slate.players },
      logs: { ...old.slate.logs, ...part.slate.logs },
      teams: { ...part.slate.teams, ...old.slate.teams },
    },
    lastPull: at,
    gameAt: { ...old.gameAt, ...Object.fromEntries(gameIds.map((g) => [g, at])) },
    meta: part.meta ?? old.meta,
  };
}

// ---------- shared cache: one build per TTL for every server instance (Vercel Blob) ----------
const cachePath = (sport: Sport) => `odds-cache/${sport}.json`;
async function loadCached(sport: Sport): Promise<Built | null> {
  if (!archiveEnabled()) return null;
  return readJson<Built>(cachePath(sport)).catch(() => null);
}
const memoBuilt = new Map<Sport, number>(); // builtAt of the resolved memo (absent while in flight)
const fresh = (b: { builtAt: number }) => Date.now() - b.builtAt < TTL() * 1000;

async function loadOrBuild(sport: Sport, force: boolean): Promise<Built> {
  if (!force) {
    const c = await loadCached(sport);
    if (c && fresh(c)) return c;
  }
  const b = await build(sport);
  // a build with no props is only kept when the slate really is empty (no games in the window);
  // otherwise an Odds API / ESPN hiccup would replace a good slate with an empty one for an hour
  const good = b.props.length > 0 || (b.slate.games.length === 0 && !!b.trulyEmpty);
  if (good) {
    if (archiveEnabled()) await writeJson(cachePath(sport), b).catch((e) => console.warn("odds cache write failed", e));
    return b;
  }
  const c = await loadCached(sport);
  if (c) return { ...c, builtAt: Math.max(c.builtAt, Date.now() - TTL() * 1000 + 5 * 60000) }; // retry in ~5 min
  return b;
}

const memoPull = new Map<Sport, Built>(); // the resolved build, to check for pre-tip refreshes

function getBuilt(sport: Sport, force = false): Promise<Built> {
  if (!force && memo.has(sport)) {
    const at = memoBuilt.get(sport);
    if (at == null) return memo.get(sport)!; // in flight
    if (Date.now() - at < TTL() * 1000) {
      const cur = memoPull.get(sport);
      const due = cur ? preTipDue(cur) : [];
      if (!due.length) return memo.get(sport)!; // still fresh
      // a game tips off soon: re-pull just those games
      memoBuilt.delete(sport);
      // another server may already have refreshed these games: reuse its copy before spending credits
      const p = loadCached(sport).then((c) => {
        const base = c && c.builtAt >= cur!.builtAt ? c : cur!;
        const still = preTipDue(base);
        return still.length ? refreshGames(sport, base, still) : base;
      }).then(
        async (b) => {
          if (archiveEnabled()) await writeJson(cachePath(sport), b).catch((e) => console.warn("odds cache write failed", e));
          memoBuilt.set(sport, b.builtAt); memoPull.set(sport, b); return b;
        },
        (e) => { console.warn("pre-tip refresh failed", e); memoBuilt.set(sport, cur!.builtAt); return cur!; },
      );
      memo.set(sport, p);
      return p;
    }
  }
  memoBuilt.delete(sport);
  const p = loadOrBuild(sport, force).then(
    (b) => { memoBuilt.set(sport, b.builtAt); memoPull.set(sport, b); return b; },
    (e) => { memo.delete(sport); throw e; },
  );
  memo.set(sport, p);
  return p;
}

/** When the shared odds for a sport were last pulled (for the Refresh throttle across instances). */
export async function oddsBuiltAt(sport: Sport): Promise<number | null> {
  const at = memoBuilt.get(sport);
  if (at != null) return at;
  return (await loadCached(sport))?.builtAt ?? null;
}

const DEFENSE_WAIT_MS = 20000;

const SNAPS_WAIT_MS = 10000;

/** Adds NFL snap counts when the slate is read. Without them the player page just hides its snaps filter. */
async function withSnaps(sport: Sport, slate: Promise<SlateBase>): Promise<SlateBase> {
  if (sport !== "NFL") return slate;
  const season = lastSeasonEspn(sport) + 1;
  const [s, snaps] = await Promise.all([slate, Promise.race([nflSnaps(season), new Promise<null>((r) => setTimeout(() => r(null), SNAPS_WAIT_MS))])]);
  return { ...s, logs: addSnaps(s.logs, snaps ?? {}) };
}

/**
 * Adds defense vs position each time the slate is read, so odds never wait for it and a slow first
 * load isn't saved with the odds for an hour. Box scores already downloaded are kept for the next try.
 */
async function withDefense(sport: Sport, slate: Promise<SlateBase>): Promise<SlateBase> {
  if (!defenseSupported(sport)) return slate;
  const [s, def] = await Promise.all([
    slate,
    Promise.race([
      leagueDefense(sport).catch((e) => { console.warn(`${sport} defense vs position failed`, e); return null; }),
      new Promise<null>((r) => setTimeout(() => r(null), DEFENSE_WAIT_MS)),
    ]),
  ]);
  return def?.teams ? { ...s, dvp: def.dvp, allowed: def.allowed, dvpTeams: def.teams } : s;
}

export const oddsApiProvider: DataProvider = {
  name: "oddsapi",
  async getSlate(sport) {
    return withDefense(sport, withSnaps(sport, getBuilt(sport).then((b) => b.slate)));
  },
  async getOdds(sport) {
    const b = await getBuilt(sport);
    const gameAt = Object.fromEntries(b.slate.games.map((g) => [g.id, b.gameAt?.[g.id] ?? b.builtAt]));
    return { updatedAt: new Date(b.lastPull ?? b.builtAt).toISOString(), props: b.props, gameAt, meta: { ...(b.meta ?? lastMeta), provider: "oddsapi" } };
  },
  /** Demo projections for live mode: each player's average over his last 10 games. */
  async sampleProjectionsCsv(sport) {
    const { slate } = await getBuilt(sport);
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
  },
  async getLineHistory() {
    return []; // historical snapshots need the paid historical endpoint (10x credits); not wired yet
  },
  async refresh(sport) {
    revalidateTag(`odds-${sport}`);
    memo.delete(sport);
    await getBuilt(sport, true);
    return { ...lastMeta, provider: "oddsapi" };
  },
  builtAt: oddsBuiltAt,
  async held(sport) {
    const c = await loadCached(sport);
    return c && { builtAt: c.builtAt, fresh: fresh(c), starts: c.slate.games.map((g) => g.start) };
  },
  /** Re-pull one game's props now and splice them into the shared build. */
  async refreshGame(sport, gameId) {
    const cur = await getBuilt(sport);
    if (!cur.slate.games.some((g) => g.id === gameId)) throw new Error("game not on the slate");
    const b = await refreshGames(sport, cur, [gameId]);
    if (b.props === cur.props) throw new Error("No odds came back for this game. Try again in a minute.");
    if (archiveEnabled()) await writeJson(cachePath(sport), b).catch((e) => console.warn("odds cache write failed", e));
    memo.set(sport, Promise.resolve(b)); memoBuilt.set(sport, b.builtAt); memoPull.set(sport, b);
    return { at: b.gameAt?.[gameId] ?? Date.now(), meta: { ...(b.meta ?? lastMeta), provider: "oddsapi" } };
  },
  gameAt: async (sport, gameId) => (await getBuilt(sport)).gameAt?.[gameId] ?? null,
};
