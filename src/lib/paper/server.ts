import { getProvider } from "../data/provider";
import { fixAbbr } from "../data/espn";
import { listArchive, getArchived, readJson, writeJson } from "../archive/server";
import { evaluateAll } from "../evaluate";
import { DEFAULT_SIM_SETTINGS } from "../sim";
import type { ResolvedProj } from "../projections";
import { PAPER_FLOOR, PAPER_STAKE, gradeBet, type PaperBet } from "./types";

/**
 * Paper trading for NBA double-doubles / triple-doubles. Server only.
 * log(): price today's DD/TD props with our simulation (not the file's DD/TD numbers) and record any 25%+ edge.
 * grade(): settle finished games from ESPN box scores.
 */
const FILE = "paper/nba-doubles.json";
// same as the site's default book list (store/app.ts DEFAULT_SETTINGS.myBooks)
const BOOKS = new Set(["kalshi", "polymarket", "fanduel", "draftkings", "betmgm", "caesars", "thescore", "hardrock", "betrivers", "fanatics", "bet365"]);
const etDay = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export const loadBets = async () => (await readJson<PaperBet[]>(FILE)) ?? [];

async function todaysProjections(): Promise<{ proj: Record<string, ResolvedProj>; file: string } | null> {
  const today = etDay(new Date());
  const entry = (await listArchive()).find((e) => e.sport === "NBA" && etDay(e.uploadedAt) === today);
  if (!entry) return null;
  const set = await getArchived(entry.id);
  if (!set) return null;
  const proj: Record<string, ResolvedProj> = {};
  for (const r of set.rows) {
    if (!r.playerId) continue;
    const values = { ...r.values };
    delete values.dd; delete values.td; // test the simulation, not the file's numbers
    proj[r.playerId] = { values, sds: r.sds ?? {}, minutes: r.minutes };
  }
  return { proj, file: entry.fileName ?? entry.name };
}

export async function logBets(bets: PaperBet[], now = new Date()): Promise<{ added: number; updated: number; note?: string }> {
  const p = await todaysProjections();
  if (!p) return { added: 0, updated: 0, note: "no NBA projections uploaded today" };
  const provider = getProvider();
  const [slate, odds] = await Promise.all([provider.getSlate("NBA"), provider.getOdds("NBA")]);
  const props = odds.props.filter((x) => x.market === "dd" || x.market === "td");
  const evals = evaluateAll(slate, props, {
    projections: p.proj, overrides: {}, sim: DEFAULT_SIM_SETTINGS, fairSource: "proj", projWeight: 1,
    sharpBooks: [], kellyFraction: 0.25,
  });
  const byId = new Map(bets.map((b) => [b.id, b]));
  let added = 0, updated = 0;
  for (const e of evals) {
    if (new Date(e.game.start) <= now || e.game.status !== "pregame") continue;
    for (const side of ["over", "under"] as const) {
      const prob = side === "over" ? e.fair?.pOver : e.fair?.pUnder;
      if (prob == null) continue;
      let best: { book: string; odds: number; edge: number } | null = null; // best price now (any edge)
      for (const b of e.books) {
        const o = side === "over" ? b.over : b.under;
        const edge = side === "over" ? b.edgeOver : b.edgeUnder;
        if (o == null || edge == null || !BOOKS.has(b.book) || (b.liquidity != null && b.liquidity < 10)) continue;
        if (!best || o > best.odds) best = { book: b.book, odds: o, edge };
      }
      if (!best) continue;
      const id = `${etDay(e.game.start)}|${e.player.id}|${e.market.key}|${side}`;
      const have = byId.get(id);
      if (have) {
        have.close = { book: best.book, odds: best.odds, at: now.toISOString() };
        updated++;
      } else if (best.edge >= PAPER_FLOOR) {
        const v = p.proj[e.player.id]?.values ?? {};
        const bet: PaperBet = {
          id, date: etDay(e.game.start), loggedAt: now.toISOString(), market: e.market.key as "dd" | "td", side,
          playerId: e.player.id, player: e.player.name, team: e.team.abbr, opp: e.opp.abbr, start: e.game.start,
          book: best.book, odds: best.odds, prob, edge: best.edge, stake: PAPER_STAKE,
          proj: { pts: v.pts, reb: v.reb, ast: v.ast }, projFile: p.file,
          close: { book: best.book, odds: best.odds, at: now.toISOString() }, status: "open",
        };
        bets.push(bet); byId.set(id, bet); added++;
      }
    }
  }
  return { added, updated };
}

type Box = { pts: number; reb: number; ast: number; min: number };
async function boxScore(date: string, team: string, opp: string): Promise<{ final: boolean; players: Map<string, Box> } | null> {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${date.replace(/-/g, "")}`, { cache: "no-store" });
  if (!r.ok) return null;
  type Ev = { id: string; status: { type: { state: string } }; competitions: { competitors: { team: { abbreviation: string } }[] }[] };
  const ev = ((await r.json()) as { events?: Ev[] }).events?.find((x) => {
    const abbrs = x.competitions[0].competitors.map((c) => fixAbbr("NBA", c.team.abbreviation));
    return abbrs.includes(team) && abbrs.includes(opp);
  });
  if (!ev) return null;
  if (ev.status.type.state !== "post") return { final: false, players: new Map() };
  const s = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${ev.id}`, { cache: "no-store" });
  if (!s.ok) return null;
  type T = { statistics: { names?: string[]; labels?: string[]; athletes: { athlete: { id: string }; stats: string[]; didNotPlay?: boolean }[] }[] };
  const d = (await s.json()) as { boxscore?: { players?: T[] } };
  const players = new Map<string, Box>();
  for (const t of d.boxscore?.players ?? []) {
    const st = t.statistics[0];
    if (!st) continue;
    const names = st.names ?? st.labels ?? [];
    const i = (k: string) => names.indexOf(k);
    for (const a of st.athletes) {
      const g = (k: string) => Number(a.stats?.[i(k)] ?? 0) || 0;
      players.set(`NBA-${a.athlete.id}`, a.didNotPlay || !a.stats?.length ? { pts: 0, reb: 0, ast: 0, min: 0 } : { pts: g("PTS"), reb: g("REB"), ast: g("AST"), min: g("MIN") });
    }
  }
  return { final: true, players };
}

export async function gradeBets(bets: PaperBet[], now = new Date()): Promise<number> {
  const open = bets.filter((b) => b.status === "open" && now.getTime() - new Date(b.start).getTime() > 2.5 * 3600e3);
  const games = new Map<string, PaperBet[]>();
  for (const b of open) { const k = `${b.date}|${[b.team, b.opp].sort().join("-")}`; games.set(k, [...(games.get(k) ?? []), b]); }
  let graded = 0;
  for (const list of games.values()) {
    const b0 = list[0];
    const box = await boxScore(b0.date, b0.team, b0.opp).catch(() => null);
    if (!box?.final) continue;
    for (const b of list) {
      const r = box.players.get(b.playerId) ?? null;
      const g = gradeBet(b, r);
      Object.assign(b, g, { result: r ?? undefined });
      graded++;
    }
  }
  return graded;
}

let running: Promise<unknown> | null = null;
/** Log new plays and grade finished ones; one run at a time per server instance. */
export async function runPaper() {
  if (running) return { skipped: true };
  const job = (async () => {
    const bets = await loadBets();
    const log = await logBets(bets).catch((e) => ({ added: 0, updated: 0, note: `log failed: ${String(e)}` }));
    const graded = await gradeBets(bets).catch(() => 0);
    if (log.added || log.updated || graded) await writeJson(FILE, bets);
    return { ...log, graded, total: bets.length };
  })();
  running = job;
  try { return await job; } finally { running = null; }
}
