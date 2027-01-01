/**
 * Live data: player props from The Odds API (sportsbooks + Kalshi/Polymarket US), teams/rosters/game logs from ESPN.
 *
 * Credits: an event-odds call costs (unique markets returned) x (regions). We request 12 books with the
 * `bookmakers` parameter, which counts as TWO regions (every 10 books = 1 region; the user chose to add Novig and ProphetX), and cache responses: every game
 * hourly (ODDS_TTL_MIN; NFL only on game days), then every 5 minutes from 4 hours out and every 2 in the last hour (oddsCache.ts).
 * The /events list and /sports calls are free.
 */
import { bookLinesFrom, linesFrom, splitLines } from "../gameLine";
import { last10Csv } from "./last10";
import { revalidateTag } from "next/cache";
import { archiveEnabled, readJson, versionOf, writeJson } from "../archive/server";
import { createOddsCache, fullEvery, horizon, type Built } from "./oddsCache";
import { normName, matchPlayer } from "../projections";
import { MARKET_BY_KEY, belowMinLine } from "../markets";
import { EXCHANGE_FEE, betterQuote } from "../bookPrice";
import { americanToProb } from "../odds";
import { POLY, depthFor, hasDepth } from "../polymarket";
import { gameDepth } from "./polymarketBook";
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

/** The quoted price with the prediction market fee added (see EXCHANGE_FEE). */
export function withFee(book: string, american: number): number {
  const rate = EXCHANGE_FEE[book];
  if (!rate) return american;
  const p = american > 0 ? 100 / (american + 100) : -american / (-american + 100);
  const q = Math.min(0.995, p + rate * p * (1 - p));
  return Math.round(q >= 0.5 ? (-100 * q) / (1 - q) : (100 * (1 - q)) / q);
}

const TTL = () => Math.max(5, Number(process.env.ODDS_TTL_MIN ?? 60)) * 60;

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
export function lastSeasonEspn(sport: Sport, now = new Date()) {
  const y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
  if (sport === "NBA") return (m >= 8 ? y + 1 : y) - 1;
  return (m >= 3 ? y : y - 1) - 1;
}

// ---------- core build ----------
async function build(sport: Sport, only?: Set<string>, skip?: Set<string>): Promise<Built> {
  const tag = `odds-${sport}`;
  const espn = await espnTeams(sport);
  const eventsRaw = await oa<OaEvent[]>(`/v4/sports/${SPORT_KEY[sport]}/events`, TTL(), tag);
  const events = eventsRaw ?? [];
  const now = Date.now();
  const upcoming = events.filter((e) => {
    const t = new Date(e.commence_time).getTime();
    return t > now - 10 * 60000 && t < now + horizon(sport) && (!only || only.has(e.id));
  });

  // moneyline, spread and total for the slate, at most once per ODDS_TTL_MIN: 3 markets x 2 book groups = 6 credits a call.
  // The end date is a whole day so the address (and the saved copy) stays the same all day, and the answer stays under Next's 2MB cache limit.
  type Lines = (OaEvent & { bookmakers: { key: string; last_update?: string; markets: { key: string; last_update?: string; outcomes: OaOutcome[] }[] }[] })[];
  const DAY = 86_400_000, until = `${new Date((Math.floor((now + horizon(sport)) / DAY) + 1) * DAY).toISOString().slice(0, 19)}Z`;
  const lines = upcoming.length
    ? (await oa<Lines>(`/v4/sports/${SPORT_KEY[sport]}/odds?markets=h2h,spreads,totals&bookmakers=${Object.keys(BOOKS).join(",")}&oddsFormat=american&includeBetLimits=true&commenceTimeTo=${until}`, TTL(), tag)) ?? []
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
    const cards = l?.bookmakers.filter((b) => b.key === "draftkings" || b.key === "fanduel"); // the game cards' spread and total
    games.push({ id: `${sport}-${e.id}`, sport, homeId: ourTeamId(sport, home), awayId: ourTeamId(sport, away), start: e.commence_time, ...linesFrom(cards, e.home_team), status: "pregame", lines: bookLinesFrom(l?.bookmakers, e.home_team, e.away_team, BOOKS, withFee) });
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
  const pulled = upcoming.filter((e) => evTeams.has(e.id) && !skip?.has(e.id));
  const odds = await pool(pulled, 4, (e) =>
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
    const e = pulled[i];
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
          // exchanges (ProphetX) list several price levels per side: keep the best one that can really be bet
          const money = o.bet_limit ?? undefined, next = { price, money };
          if (isOver) { if (betterQuote(bp.over == null ? null : { price: bp.over, money: bp.overMoney }, next)) { bp.over = price; bp.overMoney = money; bp.overLink = o.link ?? undefined; } }
          else if (betterQuote(bp.under == null ? null : { price: bp.under, money: bp.underMoney }, next)) { bp.under = price; bp.underMoney = money; bp.underLink = o.link ?? undefined; }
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
  // only games that came back with prices count as pulled; the rest keep the lines (and the age) they had
  const priced = new Set([...byId.values()].map((p) => p.gameId));
  return {
    slate, props: [...byId.values()], builtAt: at, lastPull: at, meta: { ...lastMeta }, trulyEmpty,
    gameAt: Object.fromEntries(games.filter((g) => priced.has(g.id)).map((g) => [g.id, at])), triedAt: Object.fromEntries(pulled.map((e) => [`${sport}-${e.id}`, at])),
  };
}

// ---------- shared cache: one copy for every server (Vercel Blob), see oddsCache.ts ----------
const caches = new Map<Sport, ReturnType<typeof createOddsCache>>();
function oddsCache(sport: Sport) {
  let c = caches.get(sport);
  if (!c) {
    const path = `odds-cache/${sport}.json`;
    const eventIds = (ids: Set<string>) => new Set([...ids].map((id) => id.slice(sport.length + 1))); // our game id is `${sport}-${event id}`
    c = createOddsCache({
      store: archiveEnabled() ? { version: () => versionOf(path), read: () => readJson<Built>(path), write: (b) => writeJson(path, b) } : null,
      build: (only, skip) => build(sport, only && eventIds(only), skip && eventIds(skip)),
      ttl: () => TTL() * 1000,
    });
    caches.set(sport, c);
  }
  return c;
}
const getBuilt = (sport: Sport) => oddsCache(sport).get();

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
    return withDefense(sport, withSnaps(sport, getBuilt(sport).then((b) => ({ ...b.slate, games: splitLines(b.slate.games).games }))));
  },
  async getOdds(sport) {
    const b = await getBuilt(sport);
    const gameAt = Object.fromEntries(b.slate.games.map((g) => [g.id, b.gameAt?.[g.id] ?? b.builtAt]));
    return { updatedAt: new Date(b.lastPull ?? b.builtAt).toISOString(), props: b.props, gameAt, gameLines: splitLines(b.slate.games).gameLines, meta: { ...(b.meta ?? lastMeta), provider: "oddsapi" } };
  },
  /** Demo projections for live mode: each player's average over his last 10 games. */
  async sampleProjectionsCsv(sport) {
    const { slate } = await getBuilt(sport);
    return last10Csv(slate);
  },
  async getLineHistory() {
    return []; // historical snapshots need the paid historical endpoint (10x credits); not wired yet
  },
  async refresh(sport) {
    revalidateTag(`odds-${sport}`);
    await oddsCache(sport).refresh();
    return { ...lastMeta, provider: "oddsapi" };
  },
  builtAt: async (sport) => (await oddsCache(sport).peek())?.builtAt ?? null,
  async held(sport) {
    const c = await oddsCache(sport).peek();
    return c && { builtAt: c.builtAt, fresh: Date.now() - c.builtAt < fullEvery(c, Date.now(), TTL() * 1000), starts: c.slate.games.map((g) => g.start) };
  },
  /** Re-pull one game's props now and splice them into the shared build. */
  async refreshGame(sport, gameId) {
    const b = await oddsCache(sport).refreshGame(gameId);
    return { at: b.gameAt?.[gameId] ?? Date.now(), meta: { ...(b.meta ?? lastMeta), provider: "oddsapi" } };
  },
  /** Uses the prices already saved, so it never spends credits. */
  async getDepth(sport, gameId) {
    const b = hasDepth(sport) ? await oddsCache(sport).peek() : null;
    const g = b?.slate.games.find((x) => x.id === gameId), home = g && b?.slate.teams[g.homeId], away = g && b?.slate.teams[g.awayId];
    if (!b || !g || !home || !away) return { depth: {}, seconds: 600 };
    const r = await gameDepth(sport, {
      home: home.name, away: away.name, start: g.start, props: b.props.filter((p) => p.gameId === gameId),
      lines: g.lines?.find((l) => l.book === POLY), nameOf: (id) => b.slate.players[id]?.name,
    });
    return { depth: r.depth, seconds: r.complete ? depthFor(g.start, Date.now()) / 1000 : 20 };
  },
  gameAt: async (sport, gameId) => (await oddsCache(sport).peek())?.gameAt?.[gameId] ?? null,
};
