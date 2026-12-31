import { tooThin } from "../bookPrice";
import { getProvider } from "../data/provider";
import { lastSeasonEspn } from "../data/oddsapi";
import { espnPlayerLog, fixAbbr, pool } from "../data/espn";
import { fetchInjuries, type EspnInjury } from "../data/news";
import { gameSoon, underdogPosts, type PostSport, type UnderdogPost } from "../data/underdog";
import { addPosts } from "../injuryPosts";
import { createHash } from "node:crypto";
import { listArchive, listPaths, getArchived, readJson, updateJson, writeJson } from "../archive/server";
import { evaluateAll, type EvalProp } from "../evaluate";
import { MARKET_BY_KEY, marketStats } from "../markets";
import { collectPlays, ladderRungs } from "../plays";
import { isStar } from "../stars";
import { DEFAULT_SIM_SETTINGS } from "../sim";
import { relinkRows, type ResolvedProj } from "../projections";
import type { GameLog, Sport } from "../types";
import type { ProjectionRow } from "@/store/app";
import { FINAL_WINDOW_MS, injuriesFinal, missingAhead, ruledOut, undecidedByTeam } from "./injuries";
import { isMinor, noteUndecided, ruledInSince, usual, type Seen } from "./freshness";
import { fetchLineups, surpriseStarters, type Lineups } from "./lineups";
import { canPaper, canRemove, ladderBets, mergeLadders, type LadderInput } from "./ladders";
import { shouldReadOdds } from "./schedule";
import { ALT_MAX_ODDS, ATD_FLOOR, DEFENSE_FLOOR, PAPER_FLOOR, floorFor, STAKE, STAR_MAX_ODDS, ladderStakes, stakeFor, gradeAlt, gradeBet, kindOf, type PaperBet } from "./types";

/**
 * Paper trading. Server only.
 * - NBA double-doubles / triple-doubles priced by our simulation (not the file's DD/TD numbers), 25%+ edge.
 * - Alt lines (NBA + NFL) at 25%+ edge up to +2000, picked like the Plays tab's Alt lines section (which has its own odds limit).
 * - Main lines (NBA + NFL) at 25%+ edge, picked like the Plays tab's main section, plus Anytime TD "Yes" at 0.1%+.
 * - Star ladders (NBA + NFL): every rung at 25%+ edge for players on the star list.
 * NBA defense markets (steals, blocks, steals + blocks, turnovers) use 20% in all three.
 * A bet is only logged once every injury in its game is final (NBA: except bench players the file doesn't project, and both
 * lineups are confirmed) and the projections
 * match who is playing (see injuries.ts). Injuries come from ESPN and Underdog's posts, whichever is newer.
 * - Ladder rungs people add themselves, kept in one file per person so they never mix with the bets above.
 * Each bet's best price is tracked until the start (closing line), then graded from the ESPN box score.
 */
const FILE = "paper/nba-doubles.json"; // holds every kind (name kept so existing bets stay)
// same as the site's default book list (store/app.ts DEFAULT_SETTINGS.myBooks)
const BOOKS = ["kalshi", "polymarket", "novig", "prophetx", "fanduel", "draftkings", "betmgm", "caesars", "thescore", "hardrock", "betrivers", "fanatics", "bet365"];
const BOOK_SET = new Set(BOOKS);
const SPORTS: Sport[] = ["NBA", "NFL"];
const etDay = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export const loadBets = async () => (await readJson<PaperBet[]>(FILE)) ?? [];

const projOf = (rows: ProjectionRow[]) => {
  const proj: Record<string, ResolvedProj> = {};
  for (const r of rows) {
    if (!r.playerId) continue;
    const values = { ...r.values };
    delete values.dd; delete values.td; // test the simulation, not the file's numbers
    proj[r.playerId] = { values, sds: r.sds ?? {}, minutes: r.minutes, pos: r.pos };
  }
  return proj;
};

/** NBA: today's upload. NFL: the latest upload from the last 6 days (projections come out early in the week). */
async function projections(sport: Sport, now: Date): Promise<{ file: string; rows: ProjectionRow[]; uploadedAt: string } | null> {
  const today = etDay(now);
  const weekAgo = etDay(new Date(now.getTime() - 6 * 86400e3));
  const entry = (await listArchive()).find((e) => e.sport === sport && (sport === "NBA" ? etDay(e.uploadedAt) === today : etDay(e.uploadedAt) >= weekAgo));
  if (!entry) return null;
  const set = await getArchived(entry.id);
  if (!set) return null;
  return { file: entry.fileName ?? entry.name, rows: set.rows, uploadedAt: entry.uploadedAt };
}

/** Not started yet, and on the slate the projections are for: NBA today (ET); NFL within the next 6 days. */
const pregame = (e: EvalProp, now: Date) => {
  const t = new Date(e.game.start);
  if (t <= now || e.game.status !== "pregame") return false;
  return e.game.sport === "NBA" ? etDay(t) === etDay(now) : t.getTime() - now.getTime() < 6 * 86400e3;
};

/** Best price for one side at one line among the site's books (prediction markets need $10+ liquidity). */
function bestPrice(e: EvalProp, side: "over" | "under", line?: number, maxOdds = Infinity) {
  let best: { book: string; odds: number; edge: number } | null = null;
  for (const b of e.books) {
    if (line != null && b.line !== line) continue;
    const o = side === "over" ? b.over : b.under;
    const edge = side === "over" ? b.edgeOver : b.edgeUnder;
    if (o == null || edge == null || o > maxOdds || !BOOK_SET.has(b.book) || tooThin(b, side)) continue;
    if (!best || o > best.odds) best = { book: b.book, odds: o, edge };
  }
  return best;
}

function logDoubles(bets: PaperBet[], byId: Map<string, PaperBet>, evals: EvalProp[], p: { proj: Record<string, ResolvedProj>; file: string }, now: Date, final: (e: EvalProp) => boolean) {
  let added = 0, updated = 0;
  for (const e of evals) {
    if (e.market.model.type !== "multiDouble" || !pregame(e, now)) continue;
    for (const side of ["over", "under"] as const) {
      const prob = side === "over" ? e.fair?.pOver : e.fair?.pUnder;
      const best = prob == null ? null : bestPrice(e, side, e.line);
      if (prob == null || !best) continue;
      const id = `${etDay(e.game.start)}|${e.player.id}|${e.market.key}|${side}`;
      const have = byId.get(id);
      if (have) { have.close = { book: best.book, odds: best.odds, at: now.toISOString() }; updated++; continue; }
      if (best.edge < PAPER_FLOOR || !final(e)) continue;
      const v = p.proj[e.player.id]?.values ?? {};
      const bet: PaperBet = {
        id, kind: "doubles", sport: "NBA", date: etDay(e.game.start), loggedAt: now.toISOString(), market: e.market.key, label: e.market.label, side,
        playerId: e.player.id, player: e.player.name, team: e.team.abbr, opp: e.opp.abbr, start: e.game.start,
        book: best.book, odds: best.odds, prob, edge: best.edge, stake: stakeFor("doubles", "NBA"),
        proj: { pts: v.pts, reb: v.reb, ast: v.ast }, projFile: p.file,
        close: { book: best.book, odds: best.odds, at: now.toISOString() }, status: "open",
      };
      bets.push(bet); byId.set(id, bet); added++;
    }
  }
  return { added, updated };
}

/** Closing prices for bets of one kind already logged. `maxOdds` is the price cap they were logged under. */
function closeLines(kind: "main" | "alt" | "star", sport: Sport, bets: PaperBet[], live: EvalProp[], now: Date, maxOdds?: number): number {
  let updated = 0;
  for (const b of bets) {
    if (kindOf(b) !== kind || b.sport !== sport || b.status !== "open" || new Date(b.start) <= now) continue;
    let best: ReturnType<typeof bestPrice> = null; // a line can sit on several props, so take the best across them
    for (const e of live) {
      if (e.player.id !== b.playerId || e.market.key !== b.market) continue;
      const p = bestPrice(e, b.side, b.line, maxOdds);
      if (p && (!best || p.odds > best.odds)) best = p;
    }
    if (best) { b.close = { book: best.book, odds: best.odds, at: now.toISOString() }; updated++; }
  }
  return updated;
}

/** Main lines or alt lines, picked like that section of the Plays tab. */
function logLines(kind: "main" | "alt", sport: Sport, bets: PaperBet[], byId: Map<string, PaperBet>, evals: EvalProp[], file: string, now: Date, final: (e: EvalProp) => boolean) {
  let added = 0;
  const maxOdds = kind === "alt" ? ALT_MAX_ODDS : undefined;
  const live = evals.filter((e) => pregame(e, now) && (canPaper(sport, e.market.key) || e.market.key === "anytime_td")); // only what the box score can grade
  const updated = closeLines(kind, sport, bets, live, now, maxOdds);
  const sameBet = (b: Pick<PaperBet, "date" | "playerId" | "market" | "side" | "line">) => [b.date, b.playerId, b.market, b.side, b.line].join("|");
  // when the main line moves, the same bet can turn from main to alt (or back): it is only logged once
  const other = new Set(bets.filter((b) => kindOf(b) === (kind === "main" ? "alt" : "main")).map(sameBet));
  const plays = collectPlays(live.filter(final), { myBooks: BOOKS, floor: PAPER_FLOOR, defFloor: DEFENSE_FLOOR, atdFloor: kind === "main" ? ATD_FLOOR : null, alts: false, altsOnly: kind === "alt", maxOdds, unchecked: true });
  for (const pl of plays) {
    const e = pl.e, date = etDay(e.game.start);
    const id = `${date}|${kind}|${e.player.id}|${e.market.key}|${pl.side}`; // one of each kind per player, market and side per day
    if (byId.has(id) || other.has(sameBet({ date, playerId: e.player.id, market: e.market.key, side: pl.side, line: pl.line }))) continue;
    const top = pl.books[0];
    const bet: PaperBet = {
      id, kind, sport, date, loggedAt: now.toISOString(), market: e.market.key, label: e.market.label, side: pl.side,
      line: pl.line, main: pl.main, playerId: e.player.id, player: e.player.name, team: e.team.abbr, opp: e.opp.abbr, start: e.game.start,
      book: top.book, odds: top.odds, prob: pl.p, edge: top.edge, stake: stakeFor(kind, sport, { market: e.market.key, side: pl.side, odds: top.odds, edge: top.edge }),
      proj: { mean: e.projection }, projFile: file,
      close: { book: top.book, odds: top.odds, at: now.toISOString() }, status: "open",
    };
    bets.push(bet); byId.set(id, bet); added++;
  }
  return { added, updated };
}

/**
 * Ladders for the players on the star list: overs above the main line at 25%+ edge (20%+ on defense markets), up to +500, once two or more rungs qualify.
 * One unit covers the whole ladder, so it is logged in one go and never grows. Kept apart from the alt lines, since rungs on one player win and lose together.
 */
function logStars(sport: Sport, bets: PaperBet[], byId: Map<string, PaperBet>, evals: EvalProp[], file: string, now: Date, final: (e: EvalProp) => boolean) {
  let added = 0;
  const live = evals.filter((e) => pregame(e, now) && canPaper(sport, e.market.key) && isStar(sport, e.player.name));
  const updated = closeLines("star", sport, bets, live, now, ALT_MAX_ODDS);
  const ladders = new Map<string, EvalProp[]>();
  for (const e of live.filter(final)) { const k = `${e.game.id}|${e.player.id}|${e.market.key}`; ladders.set(k, [...(ladders.get(k) ?? []), e]); }
  for (const list of ladders.values()) {
    const m = list.find((e) => !e.prop.alt);
    if (!m) continue; // no main line to climb from
    const prefix = `${etDay(m.game.start)}|star|${m.player.id}|${m.market.key}|over|`;
    const rungs = ladderRungs(list, "over", m.line, { myBooks: BOOKS, minLiquidity: 10 }).flatMap((r) => {
      const top = r.prices.find((x) => x.odds <= ALT_MAX_ODDS); // best price first
      return r.line > m.line && top && top.odds <= STAR_MAX_ODDS && top.edge >= floorFor(m.market.key) ? [{ line: r.line, p: r.p, top }] : [];
    });
    if (rungs.length < 2 || bets.some((b) => b.id.startsWith(prefix))) continue;
    const stakes = ladderStakes(STAKE[sport], rungs.map((r) => r.top.odds));
    for (const [i, { line, p, top }] of rungs.entries()) {
      const id = `${prefix}${line}`;
      const bet: PaperBet = {
        id, kind: "star", sport, date: etDay(m.game.start), loggedAt: now.toISOString(), market: m.market.key, label: m.market.label, side: "over",
        line, main: m.line, playerId: m.player.id, player: m.player.name, team: m.team.abbr, opp: m.opp.abbr, start: m.game.start,
        book: top.book, odds: top.odds, prob: p, edge: top.edge, stake: stakes[i], proj: { mean: m.projection }, projFile: file,
        close: { book: top.book, odds: top.odds, at: now.toISOString() }, status: "open",
      };
      bets.push(bet); byId.set(id, bet); added++;
    }
  }
  return { added, updated };
}

const SEEN_FILE = "paper/nba-questionable.json";
interface NbaNow { list: EspnInjury[]; lineups: Lineups; seen: Seen; posts?: UnderdogPost[] }

const POST_HOURS: Record<PostSport, number> = { NBA: 6, NFL: 12 }; // ESPN has caught up on anything older

/** ESPN's injuries plus Underdog's posts when a game is close. ESPN's stand alone when X is slow, down or not needed. */
async function injuriesNow(sport: PostSport, now: Date): Promise<{ list: EspnInjury[]; posts?: UnderdogPost[] }> {
  const ask = async () => {
    const game = await gameSoon(sport, now.getTime());
    const posts = game && (await underdogPosts(sport, now.getTime(), true, POST_HOURS[sport]));
    return posts ? { posts, week: game.week } : null;
  };
  const [list, got] = await Promise.all([
    fetchInjuries(sport).catch(() => []),
    Promise.race([ask().catch((e) => { console.warn("Underdog posts", e); return null; }), new Promise<null>((r) => setTimeout(r, 10_000, null))]),
  ]);
  return got ? { list: addPosts(list, got.posts, now, got.week), posts: got.posts } : { list };
}

/** NBA injuries (ESPN and Underdog, newest wins) and lineups right now, remembering who is questionable. Runs with or without projections, so nobody is missed. */
async function nbaNow(now: Date): Promise<NbaNow> {
  const [{ list, posts }, lineups, had] = await Promise.all([injuriesNow("NBA", now), fetchLineups(etDay(now)), readJson<Seen>(SEEN_FILE)]);
  const seen = noteUndecided(had ?? {}, list, lineups, now);
  if (JSON.stringify(seen) !== JSON.stringify(had ?? {})) await writeJson(SEEN_FILE, seen);
  return { list, lineups, seen, posts };
}

/** Game logs for NBA players without props, who aren't on the slate. Anyone whose log didn't fully load is left out, so he still counts. */
async function missingLogs(ids: string[]): Promise<Record<string, GameLog[]>> {
  const out: Record<string, GameLog[]> = {};
  await pool(ids, 8, async (id) => {
    // a slow answer counts as none, so it can't use up the run's 60 seconds
    const slow = new Promise<null>((r) => setTimeout(r, 6000, null));
    const l = await Promise.race([espnPlayerLog("NBA", id.slice("NBA-".length), lastSeasonEspn("NBA")).catch(() => null), slow]);
    if (l && !l.missing) out[id] = l.logs;
  });
  return out;
}

const countPosts = (posts: UnderdogPost[]) => { const s = posts.flatMap((p) => p.status ?? []); return `${s.filter((x) => x.out).length} out, ${s.filter((x) => !x.out).length} available`; };

export async function logBets(bets: PaperBet[], now = new Date()) {
  const byId = new Map(bets.map((b) => [b.id, b]));
  const out: Record<string, { added: number; updated: number; note?: string; lineups?: string; underdog?: string; outdated?: Record<string, string[]> }> = {};
  const nba = await nbaNow(now).catch((e): NbaNow => { console.warn("NBA status", e); return { list: [], lineups: new Map(), seen: {} }; });
  for (const sport of SPORTS) {
    try {
      const up = await projections(sport, now);
      if (!up) { out[sport] = { added: 0, updated: 0, note: "no recent projections uploaded" }; continue; }
      const provider = getProvider();
      if (provider.held && !shouldReadOdds(await provider.held(sport), now.getTime())) { out[sport] = { added: 0, updated: 0, note: "waiting for a game to get close" }; continue; }
      const [slate, odds] = await Promise.all([provider.getSlate(sport), provider.getOdds(sport)]);
      if (!slate.games.some((g) => new Date(g.start) > now)) { out[sport] = { added: 0, updated: 0, note: "no upcoming games" }; continue; }
      // players whose odds came after the upload are linked now, the same as on the site
      const rows = relinkRows(up.rows, sport, Object.values(slate.players), slate.teams, {});
      const p = { ...up, rows, proj: projOf(rows) };
      const evals = evaluateAll(slate, odds.props, { projections: p.proj, overrides: {}, sim: DEFAULT_SIM_SETTINGS, fairSource: "proj", projWeight: 1, sharpBooks: [], kellyFraction: 0.25 });
      // no injury list = nothing is known to be final, so log nothing new (closing prices still update)
      const { list, posts } = sport === "NBA" ? nba : await injuriesNow("NFL", now);
      const soon = slate.games.some((g) => { const t = Date.parse(g.start) - now.getTime(); return t > 0 && t <= FINAL_WINDOW_MS; });
      const lineups: Lineups = sport === "NBA" ? nba.lineups : new Map();
      const upcoming = new Set(slate.games.filter((g) => new Date(g.start) > now && etDay(g.start) === etDay(now)).flatMap((g) => [g.homeId, g.awayId]).map((id) => slate.teams[id]?.abbr));
      // everyone questionable today whose game is close
      const near = new Set(slate.games.filter((g) => { const t = Date.parse(g.start) - now.getTime(); return t > 0 && t <= FINAL_WINDOW_MS; }).flatMap((g) => [g.homeId, g.awayId]).map((id) => slate.teams[id]?.abbr));
      const tagged = sport === "NBA" ? Object.entries(nba.seen).filter(([, s]) => near.has(s.team)) : [];
      const extra = await missingLogs(tagged.map(([id]) => id).filter((id) => !slate.logs[id]?.length));
      const usualFor = (id: string) => usual(slate.logs[id]?.length ? slate.logs[id] : extra[id]);
      const outdated = sport === "NBA" ? ruledInSince(nba.seen, list, lineups, p.rows, p.uploadedAt, usualFor) : new Map<string, string[]>();
      const minor = new Set(tagged.filter(([id, s]) => isMinor(p.rows, id, s.name, s.team, usualFor(id))).map(([id]) => id));
      const undecided = undecidedByTeam(sport, list, lineups, minor);
      const gone = ruledOut(sport, list);
      const final = (e: EvalProp) => {
        const team = e.team.abbr, teams = [team, e.opp.abbr];
        if (!injuriesFinal(undecided, teams, e.game.start, now)) return false;
        if (sport === "NBA" && (!teams.every((t) => lineups.get(t)?.confirmed) || surpriseStarters(p.rows, team, lineups.get(team)!.starters).length || outdated.has(team))) return false;
        return !missingAhead(sport, p.rows, e.player.id, team, (id) => gone.has(id)).length;
      };
      const d = sport === "NBA" ? logDoubles(bets, byId, evals, p, now, final) : { added: 0, updated: 0 };
      const m = logLines("main", sport, bets, byId, evals, p.file, now, final);
      const a = logLines("alt", sport, bets, byId, evals, p.file, now, final);
      const s = logStars(sport, bets, byId, evals, p.file, now, final);
      out[sport] = { added: d.added + m.added + a.added + s.added, updated: d.updated + m.updated + a.updated + s.updated, ...(!undecided ? { note: "injury list unavailable, no new bets" } : sport === "NBA" && soon && !lineups.size ? { note: "lineups unavailable, no new bets" } : {}), outdated: Object.fromEntries([...outdated].filter(([t]) => upcoming.has(t))), ...(posts && { underdog: countPosts(posts) }) };
    } catch (e) {
      out[sport] = { added: 0, updated: 0, note: `log failed: ${String(e)}` };
    }
  }
  if (out.NBA) out.NBA.lineups = `${nba.lineups.size} teams, ${[...nba.lineups.values()].filter((l) => l.confirmed).length} confirmed`;
  return out;
}

type Box = Record<string, number>;
const PATH: Record<string, string> = { NBA: "basketball/nba", NFL: "football/nfl" };
const NFL_KEYS: Record<string, string | [string, string]> = {
  "completions/passingAttempts": ["pass_cmp", "pass_att"], passingYards: "pass_yds", passingTouchdowns: "pass_td",
  rushingAttempts: "rush_att", rushingYards: "rush_yds", rushingTouchdowns: "rush_td", longRushing: "rush_long",
  receptions: "rec", receivingYards: "rec_yds", receivingTouchdowns: "rec_td", longReception: "rec_long",
};
const n = (s: string | undefined) => Number(String(s ?? "").replace(/[^0-9.\-]/g, "")) || 0;

/** Box score for one game: player id -> stats. Players who didn't play are missing (NFL) or have min 0 (NBA). */
async function boxScore(sport: Sport, date: string, team: string, opp: string): Promise<{ final: boolean; players: Map<string, Box>; starters: string[] } | null> {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/scoreboard?dates=${date.replace(/-/g, "")}`, { cache: "no-store" });
  if (!r.ok) return null;
  type Ev = { id: string; status: { type: { state: string } }; competitions: { competitors: { team: { abbreviation: string } }[] }[] };
  const ev = ((await r.json()) as { events?: Ev[] }).events?.find((x) => {
    const abbrs = x.competitions[0].competitors.map((c) => fixAbbr(sport, c.team.abbreviation));
    return abbrs.includes(team) && abbrs.includes(opp);
  });
  if (!ev) return null;
  if (ev.status.type.state !== "post") return { final: false, players: new Map(), starters: [] };
  const s = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/summary?event=${ev.id}`, { cache: "no-store" });
  if (!s.ok) return null;
  type St = { name?: string; keys?: string[]; names?: string[]; labels?: string[]; athletes: { athlete: { id: string; displayName?: string }; stats: string[]; didNotPlay?: boolean; starter?: boolean }[] };
  const d = (await s.json()) as { boxscore?: { players?: { team?: { abbreviation?: string }; statistics: St[] }[] } };
  const players = new Map<string, Box>();
  const starters: string[] = []; // NBA: the five who started for `team`
  for (const t of d.boxscore?.players ?? []) {
    if (sport === "NBA") {
      const st = t.statistics[0];
      if (!st) continue;
      const names = st.names ?? st.labels ?? [];
      for (const a of st.athletes) {
        if (a.starter && fixAbbr(sport, t.team?.abbreviation ?? "") === team) starters.push(a.athlete.displayName ?? "");
        const raw = (k: string) => a.stats?.[names.indexOf(k)];
        const pair = (k: string) => String(raw(k) ?? "0-0").split("-").map(n);
        if (a.didNotPlay || !a.stats?.length) { players.set(`NBA-${a.athlete.id}`, { min: 0 }); continue; }
        const [fg3m, fg3a] = pair("3PT"), [fgm, fga] = pair("FG"), [ftm] = pair("FT");
        players.set(`NBA-${a.athlete.id}`, {
          min: n(raw("MIN")), pts: n(raw("PTS")), reb: n(raw("REB")), ast: n(raw("AST")), stl: n(raw("STL")), blk: n(raw("BLK")), tov: n(raw("TO")),
          fg3m, fg3a, fgm_nba: fgm, fga, ftm,
        });
      }
    } else {
      for (const st of t.statistics) {
        if (!["passing", "rushing", "receiving"].includes(st.name ?? "")) continue;
        for (const a of st.athletes) {
          const id = `${sport}-${a.athlete.id}`;
          const box = players.get(id) ?? { min: 1 };
          (st.keys ?? []).forEach((k, i) => {
            const m = NFL_KEYS[k];
            if (!m) return;
            if (Array.isArray(m)) { const [x, y] = String(a.stats[i] ?? "0/0").split("/").map(n); box[m[0]] = x; box[m[1]] = y; }
            else box[m] = n(a.stats[i]);
          });
          players.set(id, box);
        }
      }
    }
  }
  return { final: true, players, starters };
}

export async function gradeBets(bets: PaperBet[], now = new Date()): Promise<number> {
  const open = bets.filter((b) => b.status === "open" && now.getTime() - new Date(b.start).getTime() > (b.sport === "NFL" ? 3.5 : 2.5) * 3600e3);
  const games = new Map<string, PaperBet[]>();
  for (const b of open) { const k = `${b.sport ?? "NBA"}|${b.date}|${[b.team, b.opp].sort().join("-")}`; games.set(k, [...(games.get(k) ?? []), b]); }
  let graded = 0;
  for (const list of games.values()) {
    const b0 = list[0];
    const box = await boxScore(b0.sport ?? "NBA", b0.date, b0.team, b0.opp).catch(() => null);
    if (!box?.final) continue;
    // ESPN's NFL box score leaves out anyone without a stat. If he was on the field his total is 0, not a void.
    const blank = b0.sport === "NFL" ? list.filter((b) => !box.players.has(b.playerId)) : [];
    const played = new Map<string, Set<string> | null>();
    for (const b of blank) if (!played.has(b.team)) played.set(b.team, await nflPlayed(b.date, b.team, b.opp).catch(() => null));
    for (const b of list) {
      const who = blank.includes(b) ? played.get(b.team) : undefined;
      if (who === null && now.getTime() - new Date(b.start).getTime() < 24 * 3600e3) continue; // roster not readable yet: try again next run
      const r = box.players.get(b.playerId) ?? (who?.has(b.playerId) ? { min: 1 } : null);
      if (kindOf(b) === "doubles") {
        const g = gradeBet(b, r ? { pts: r.pts ?? 0, reb: r.reb ?? 0, ast: r.ast ?? 0, min: r.min ?? 0 } : null);
        Object.assign(b, g, { result: r ?? undefined });
      } else {
        const m = MARKET_BY_KEY[b.market];
        Object.assign(b, gradeAlt(b, m ? marketStats(m) : [], r), { result: r ?? undefined });
      }
      graded++;
    }
  }
  return graded;
}

/** NFL players on the game roster who played. ESPN's box score leaves out anyone without a stat, so it can't tell. */
async function nflPlayed(date: string, team: string, opp: string): Promise<Set<string>> {
  const get = async <T,>(url: string): Promise<T> => {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    return (await r.json()) as T;
  };
  type Ev = { id: string; competitions: { competitors: { team: { id: string; abbreviation: string } }[] }[] };
  const { events } = await get<{ events: Ev[] }>(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${date.replace(/-/g, "")}`);
  const abbr = (c: { team: { abbreviation: string } }) => fixAbbr("NFL", c.team.abbreviation);
  const ev = events.find((e) => { const a = e.competitions[0].competitors.map(abbr); return a.includes(team) && a.includes(opp); });
  const id = ev?.competitions[0].competitors.find((c) => abbr(c) === team)?.team.id;
  if (!ev || !id) throw new Error("game not found");
  const { entries } = await get<{ entries?: { playerId: number | string; didNotPlay?: boolean }[] }>(
    `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${ev.id}/competitions/${ev.id}/competitors/${id}/roster`);
  if (!entries?.length) throw new Error("no roster");
  return new Set(entries.filter((e) => !e.didNotPlay).map((e) => `NFL-${e.playerId}`));
}

const SCRATCH_GAMES = 12; // team-games checked per run; older bets catch up over a few runs

const SCRATCH_RULE = 3; // raise it when the rule changes and every graded bet is checked again

/** Mark graded bets priced for a different lineup than the one that played. Anything that fails is retried next run. */
export async function markScratches(bets: PaperBet[]): Promise<number> {
  const teams = new Map<string, PaperBet[]>();
  for (const b of bets) {
    if (b.status === "open" || b.scratchRule === SCRATCH_RULE) continue;
    const k = `${b.sport ?? "NBA"}|${b.date}|${b.team}`;
    teams.set(k, [...(teams.get(k) ?? []), b]);
  }
  if (!teams.size) return 0;
  const archive = await listArchive();
  let marked = 0;
  await Promise.all([...teams.values()].slice(-SCRATCH_GAMES).map(async (list) => {
    try {
      const { sport = "NBA", date, team, opp } = list[0];
      let played: Set<string>, five: string[] = [];
      if (sport === "NFL") played = await nflPlayed(date, team, opp);
      else {
        const box = await boxScore(sport, date, team, opp);
        if (!box?.final || !box.players.size) return;
        five = box.starters;
        played = new Set([...box.players].filter(([, s]) => (s.min ?? 0) > 0).map(([id]) => id));
      }
      for (const b of list) {
        const entry = archive.find((e) => e.sport === sport && (e.fileName ?? e.name) === b.projFile);
        const set = entry && (await getArchived(entry.id));
        if (!set) { b.scratched ??= []; b.scratchRule = SCRATCH_RULE; continue; } // file deleted: can't know
        b.scratched = missingAhead(sport, set.rows, b.playerId, team, (id) => !played.has(id)).map((r) => r.name);
        b.surprise = sport === "NBA" ? surpriseStarters(set.rows, team, five) : [];
        b.scratchRule = SCRATCH_RULE;
        marked++;
      }
    } catch { /* next run */ }
  }));
  return marked;
}

const LADDERS = "paper/ladders/";
/** One file per person, named by a code instead of the email. */
const ladderFile = (email: string | null) => `${LADDERS}${email ? createHash("sha256").update(email).digest("hex").slice(0, 24) : "local"}.json`;
export const loadLadders = async (email: string | null) => (await readJson<PaperBet[]>(ladderFile(email))) ?? [];

/** Add the picked rungs. Resolves to all of this person's ladder bets, or why it couldn't. */
export async function addLadder(email: string | null, input: LadderInput): Promise<PaperBet[] | string> {
  if (!SPORTS.includes(input.sport)) return "Paper Trades covers NBA and NFL only.";
  const add = ladderBets(input, await getProvider().getSlate(input.sport));
  return typeof add === "string" ? add : updateJson<PaperBet[]>(ladderFile(email), [], (had) => mergeLadders(had, add));
}

export async function removeLadder(email: string | null, id: string): Promise<PaperBet[] | string> {
  let started = false;
  const bets = await updateJson<PaperBet[]>(ladderFile(email), [], (had) => {
    const b = had.find((x) => x.id === id);
    started = !!b && !canRemove(b);
    return b && !started ? had.filter((x) => x.id !== id) : null;
  });
  return started ? "This game has already started." : bets;
}

/** Closing prices for ladder rungs. Reads odds already saved; old ones are pulled again only when one of these games is about to start. */
async function closeLadders(sport: Sport, bets: PaperBet[], now: Date) {
  const waiting = bets.filter((b) => b.sport === sport && b.status === "open" && new Date(b.start) > now);
  if (!waiting.length) return;
  const provider = getProvider();
  if (provider.held) {
    const held = await provider.held(sport);
    if (!held || !shouldReadOdds({ ...held, builtAt: now.getTime(), starts: waiting.map((b) => b.start) }, now.getTime())) return;
  }
  const { props } = await provider.getOdds(sport);
  for (const b of waiting) {
    let best: { book: string; odds: number } | null = null;
    for (const p of props) {
      if (p.playerId !== b.playerId || p.market !== b.market) continue;
      for (const x of p.books) {
        if (x.line !== b.line || x.over == null || !BOOK_SET.has(x.book) || tooThin(x, "over")) continue;
        if (!best || x.over > best.odds) best = { book: x.book, odds: x.over };
      }
    }
    if (best) b.close = { ...best, at: now.toISOString() };
  }
}

/** Update closing prices and grade everyone's ladder rungs. Returns how many were graded. */
export async function runLadders(now = new Date()): Promise<number> {
  const files = await Promise.all((await listPaths(LADDERS)).map(async (path) => ({ path, bets: ((await readJson<PaperBet[]>(path)) ?? []).filter((b) => b.status === "open") })));
  const open = files.flatMap((f) => f.bets);
  if (!open.length) return 0;
  const before = new Map(open.map((b) => [b, JSON.stringify(b)]));
  for (const sport of SPORTS) await closeLadders(sport, open, now).catch((e) => console.warn("ladder closing prices", e));
  const graded = await gradeBets(open, now).catch(() => 0);
  for (const f of files) {
    const changed = new Map(f.bets.filter((b) => JSON.stringify(b) !== before.get(b)).map((b) => [b.id, b]));
    // only these bets are replaced, so a rung added or removed while this ran stays that way
    if (changed.size) await updateJson<PaperBet[]>(f.path, [], (had) => had.map((b) => changed.get(b.id) ?? b));
  }
  return graded;
}

let running: Promise<unknown> | null = null;
/** Log new plays and grade finished ones; one run at a time per server instance. */
export async function runPaper() {
  if (running) return { skipped: true };
  const job = (async () => {
    const bets = await loadBets();
    const before = JSON.stringify(bets);
    const log = await logBets(bets);
    const graded = await gradeBets(bets).catch(() => 0);
    await markScratches(bets).catch(() => 0);
    if (JSON.stringify(bets) !== before) await writeJson(FILE, bets);
    const ladders = await runLadders().catch((e) => { console.warn("ladders", e); return 0; });
    return { ...log, graded: graded + ladders, total: bets.length };
  })();
  running = job;
  try { return await job; } finally { running = null; }
}
