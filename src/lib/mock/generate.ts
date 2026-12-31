import { makeDist, rng, hashStr } from "../dist";
import { MARKETS, marketValue, marketStats, type MarketDef } from "../markets";
import { buildModel, noPushProbs, DEFAULT_SIM_SETTINGS } from "../sim";
import { probToAmerican } from "../odds";
import { BOOKS, type BookPrice, type Game, type GameLog, type Player, type Prop, type Slate, type Sport, type Team } from "../types";
import { TEAM_DATA, FIRST, LAST } from "./teams";

type Means = Record<string, number>;

const NBA_ARCH: Record<string, Means> = {
  PG: { pts: 21, reb: 4.5, ast: 7.5, fg3m: 2.6, stl: 1.2, blk: 0.3, tov: 3, fga: 17, fg3a: 7, ftm: 4, q1pts: 5.5, q1reb: 1.1, q1ast: 2 },
  SG: { pts: 18, reb: 4, ast: 4, fg3m: 2.8, stl: 1, blk: 0.4, tov: 2, fga: 15, fg3a: 7.5, ftm: 3, q1pts: 4.8, q1reb: 1, q1ast: 1 },
  SF: { pts: 16, reb: 6, ast: 3, fg3m: 2, stl: 1, blk: 0.6, tov: 1.8, fga: 13, fg3a: 5.5, ftm: 2.5, q1pts: 4.2, q1reb: 1.5, q1ast: 0.8 },
  PF: { pts: 15, reb: 8, ast: 2.8, fg3m: 1.3, stl: 0.8, blk: 1, tov: 1.6, fga: 12, fg3a: 3.5, ftm: 2.8, q1pts: 4, q1reb: 2, q1ast: 0.7 },
  C: { pts: 14, reb: 11, ast: 2.5, fg3m: 0.4, stl: 0.7, blk: 1.8, tov: 1.8, fga: 10, fg3a: 1, ftm: 3, q1pts: 3.8, q1reb: 2.8, q1ast: 0.6 },
};
const FB_ARCH: Record<string, Means> = {
  QB: { pass_yds: 245, pass_td: 1.7, pass_att: 34, pass_cmp: 22, pass_int: 0.7, pass_long: 38, rush_yds: 18, rush_att: 4, rush_long: 8, rush_td: 0.15 },
  RB: { rush_yds: 68, rush_att: 15, rush_long: 17, rec_yds: 22, rec: 3, rec_long: 11, rush_td: 0.5, rec_td: 0.1 },
  WR: { rec_yds: 66, rec: 5.2, rec_long: 26, rec_td: 0.4, rush_yds: 2, rush_att: 0.3, rush_td: 0.02 },
  TE: { rec_yds: 42, rec: 4, rec_long: 17, rec_td: 0.3 },
  K: { kick_pts: 8, fgm: 1.7 },
  LB: { tkl_ast: 7.5, sacks: 0.3 },
  DL: { tkl_ast: 3.5, sacks: 0.55 },
  DB: { tkl_ast: 5.5, sacks: 0.05 },
};
const NBA_ROSTER = ["PG", "SG", "SF", "PF", "C", "SG", "PF"];
const FB_ROSTER = ["QB", "RB", "WR", "WR", "TE", "K", "LB", "DL", "DB"];

const ALT_STEP: Record<string, number> = { pts: 2, reb: 1, ast: 1, fg3m: 1, pra: 3, pass_yds: 15, rush_yds: 10, rec_yds: 10, rec: 1 };

function round5(x: number) { return Math.round(x / 5) * 5; }

function priceFromProb(p: number, vig: number, bookType: string): number {
  const imp = Math.min(0.97, Math.max(0.03, p * (1 + vig)));
  const am = probToAmerican(imp);
  if (bookType === "sportsbook") {
    const r = round5(am);
    return r > -100 && r < 100 ? (r >= 0 ? 100 : -105) : r;
  }
  const r = Math.round(am);
  return r > -100 && r < 100 ? (r >= 0 ? 100 : -101) : r;
}

function dateAt(base: Date, dayOffset: number, utcHour: number, min = 0) {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + dayOffset, utcHour, min));
  return d.toISOString();
}

interface Built { slate: Slate; trueMeans: Record<string, Means> }

const cache = new Map<string, Built>();
const MOCK_SETTINGS = { ...DEFAULT_SIM_SETTINGS, mcRuns: 3000 };

export function generateSlate(sport: Sport, now = new Date()): Built {
  const dayKey = `${sport}:${now.toISOString().slice(0, 10)}`;
  const hit = cache.get(dayKey);
  if (hit) return hit;
  const rand = rng(hashStr(dayKey));
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const gauss = () => { const u = Math.max(rand(), 1e-9), v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const shuffle = <T,>(a: T[]) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

  const isNBA = sport === "NBA";
  const currentSeason = 2026;

  // ---------- teams ----------
  const teams: Record<string, Team> = {};
  const nTeams = TEAM_DATA[sport].length;
  const confCounts: Record<string, number> = {};
  for (const [abbr, name, color, conf] of TEAM_DATA[sport]) {
    const id = `${sport}-${abbr}`;
    const gp = isNBA ? 5 : sport === "NFL" ? 8 : 9;
    const w = Math.floor(rand() * (gp + 1));
    confCounts[conf] = (confCounts[conf] ?? 0) + 1;
    teams[id] = {
      id, sport, abbr, name, color, conference: conf, record: `${w}-${gp - w}`,
      recent: Array.from({ length: 5 }, () => (rand() < 0.5 ? "W" : "L")),
    };
  }
  // conference rank by wins
  const byConf: Record<string, Team[]> = {};
  Object.values(teams).forEach((t) => (byConf[t.conference!] ??= []).push(t));
  Object.values(byConf).forEach((ts) => ts.sort((a, b) => parseInt(b.record) - parseInt(a.record)).forEach((t, i) => (t.confRank = i + 1)));

  // ---------- games ----------
  const teamIds = shuffle(Object.keys(teams));
  const games: Game[] = [];
  const slots = isNBA
    ? [[0, 23, 0], [0, 23, 30], [0, 23, 30], [1, 0, 0], [1, 0, 0], [1, 2, 0], [1, 23, 30], [2, 0, 0]]
    : sport === "NFL"
      ? [[1, 17, 0], [1, 17, 0], [1, 17, 0], [1, 17, 0], [1, 20, 5], [1, 20, 25], [1, 20, 25], [2, 0, 20], [3, 0, 15]]
      : [[0, 16, 0], [0, 16, 0], [0, 19, 30], [0, 19, 30], [0, 23, 30], [0, 23, 30], [1, 0, 30], [7, 16, 0]];
  slots.forEach(([d, h, m], i) => {
    const home = teamIds[i * 2], away = teamIds[i * 2 + 1];
    if (!home || !away) return;
    const spread = Math.round(gauss() * (isNBA ? 5 : 4.5) * 2) / 2;
    const total = isNBA ? Math.round((226 + gauss() * 6) * 2) / 2 : sport === "NFL" ? Math.round((44 + gauss() * 4) * 2) / 2 : Math.round((52 + gauss() * 7) * 2) / 2;
    games.push({ id: `${sport}-G${i + 1}`, sport, homeId: home, awayId: away, start: dateAt(now, d, h, m), spread, total, status: "pregame" });
  });

  // ---------- defense vs position ----------
  const dvpTeams = sport === "CFB" ? 134 : nTeams;
  const positions = isNBA ? ["PG", "SG", "SF", "PF", "C"] : Object.keys(FB_ARCH);
  const allStats = Array.from(new Set(Object.values(isNBA ? NBA_ARCH : FB_ARCH).flatMap((m) => Object.keys(m))));
  const dvp: Slate["dvp"] = {};
  const allowed: Slate["allowed"] = {};
  for (const tid of Object.keys(teams)) { dvp[tid] = {}; allowed[tid] = {}; }
  for (const pos of positions) {
    const arch = (isNBA ? NBA_ARCH : FB_ARCH)[pos];
    for (const st of allStats) {
      const order = shuffle(Object.keys(teams));
      order.forEach((tid, i) => {
        // rank among dvpTeams, spread evenly
        const rank = Math.max(1, Math.round(((i + 0.5) / order.length) * dvpTeams));
        (dvp[tid][pos] ??= {})[st] = rank;
        const base = arch[st] ?? 0;
        (allowed[tid][pos] ??= {})[st] = +(base * (0.85 + 0.3 * (rank / dvpTeams))).toFixed(1);
      });
    }
    // touchdown markets rank on total TDs
    if (!isNBA) for (const tid of Object.keys(teams)) {
      const r = dvp[tid][pos], a = allowed[tid][pos];
      r.td = Math.round((r.rush_td + r.rec_td) / 2);
      a.td = +(a.rush_td + a.rec_td).toFixed(1);
    }
  }

  // ---------- players ----------
  const players: Record<string, Player> = {};
  const base: Record<string, Means> = {};
  const usedNames = new Set<string>();
  const teamPlayers: Record<string, string[]> = {};
  let pid = 0;
  for (const tid of Object.keys(teams)) {
    const roster = isNBA ? NBA_ROSTER : FB_ROSTER;
    teamPlayers[tid] = [];
    roster.forEach((pos, idx) => {
      let name = "";
      do { name = `${pick(FIRST)} ${pick(LAST)}`; } while (usedNames.has(name));
      usedNames.add(name);
      const id = `${sport}-P${++pid}`;
      players[id] = { id, sport, name, teamId: tid, pos };
      const arch = (isNBA ? NBA_ARCH : FB_ARCH)[pos];
      const bench = isNBA ? idx >= 5 : pos === "WR" && teamPlayers[tid].some((p) => players[p].pos === "WR");
      const star = (bench ? 0.6 : 1) * (0.72 + rand() * 0.6) * (sport === "CFB" ? 1.05 : 1);
      base[id] = Object.fromEntries(Object.entries(arch).map(([k, v]) => [k, v * (k === "pass_long" || k === "rec_long" || k === "rush_long" ? Math.sqrt(star) : star)]));
      teamPlayers[tid].push(id);
    });
  }

  // ---------- game logs ----------
  const logs: Record<string, GameLog[]> = {};
  const nPrev = isNBA ? 22 : 10;
  const nCur = isNBA ? 5 : sport === "NFL" ? 8 : 9;
  const settings = DEFAULT_SIM_SETTINGS;
  const oppOf = (tid: string) => {
    const g = games.find((g) => g.homeId === tid || g.awayId === tid);
    return g ? (g.homeId === tid ? g.awayId : g.homeId) : null;
  };
  for (const tid of Object.keys(teams)) {
    const roster = teamPlayers[tid];
    const star = roster[0];
    const todayOpp = oppOf(tid);
    const sched: { date: string; season: number; opp: string; home: boolean; gameFactor: number; starOut: boolean }[] = [];
    const others = Object.keys(teams).filter((t) => t !== tid);
    for (let i = 0; i < nPrev + nCur; i++) {
      const cur = i >= nPrev;
      const k = cur ? i - nPrev : i;
      const gap = isNBA ? 2 : 7;
      const date = cur
        ? new Date(now.getTime() - (nCur - k) * gap * 86400000).toISOString().slice(0, 10)
        : new Date(Date.UTC(2026, isNBA ? 3 : 11, 28) - (nPrev - k) * gap * 86400000).toISOString().slice(0, 10);
      const forceH2H = todayOpp && (i === 3 || i === nPrev - 2 || (isNBA && i === 12));
      sched.push({
        date, season: cur ? currentSeason : currentSeason - 1,
        opp: forceH2H ? todayOpp : pick(others), home: rand() < 0.5,
        gameFactor: 1 + gauss() * 0.1, starOut: rand() < 0.12,
      });
    }
    for (const id of roster) {
      const p = players[id];
      logs[id] = sched.map((g) => {
        const out = g.starOut && id !== star;
        const usage = out ? 1.12 : 1;
        const opp = g.opp;
        const stats: Record<string, number> = {};
        for (const [k, mu] of Object.entries(base[id])) {
          const r = dvp[opp]?.[p.pos]?.[k] ?? dvpTeams / 2;
          const matchup = 0.88 + 0.24 * (r / dvpTeams);
          const mean = mu * g.gameFactor * usage * matchup;
          const st = settings.stats[`${sport}:${k}`];
          const d = makeDist(st.dist, Math.max(mean, 0.01), Math.max(st.minSd, st.cv * mean));
          stats[k] = Math.max(0, Math.round(d.inv(rand())));
        }
        if (isNBA) {
          stats.q1pts = Math.min(stats.q1pts, stats.pts);
          stats.fg3m = Math.min(stats.fg3m, stats.fg3a);
        } else {
          if (stats.rec != null && stats.rec === 0) { stats.rec_yds = 0; stats.rec_long = 0; }
          if (stats.rec_long != null) stats.rec_long = Math.min(stats.rec_long, stats.rec_yds);
          if (stats.rush_long != null) stats.rush_long = Math.min(stats.rush_long, stats.rush_yds);
          if (stats.pass_cmp != null) stats.pass_cmp = Math.min(stats.pass_cmp, stats.pass_att);
        }
        const minutes = isNBA ? Math.round((p.pos && roster.indexOf(id) < 5 ? 33 : 21) * (0.85 + rand() * 0.3)) : Math.round(45 + rand() * 25);
        return { date: g.date, season: g.season, oppId: opp, home: g.home, minutes, stats, teamId: tid };
      }).filter((_, i) => id !== star || !sched[i].starOut);
    }
  }

  // ---------- true means for tonight & props ----------
  const trueMeans: Record<string, Means> = {};
  const props: Prop[] = [];
  for (const g of games) {
    for (const [tid, opp, isHome] of [[g.homeId, g.awayId, true], [g.awayId, g.homeId, false]] as const) {
      const tSpread = isHome ? g.spread ?? 0 : -(g.spread ?? 0);
      const env = (isNBA ? g.total / 226 : g.total / (sport === "NFL" ? 44 : 52)) * (1 - tSpread * 0.006);
      for (const id of teamPlayers[tid]) {
        const p = players[id];
        const tm: Means = {};
        for (const [k, mu] of Object.entries(base[id])) {
          const r = dvp[opp]?.[p.pos]?.[k] ?? dvpTeams / 2;
          tm[k] = mu * (0.88 + 0.24 * (r / dvpTeams)) * (k === "kick_pts" || k.startsWith("pass") || k.startsWith("rec") || k === "pts" ? env : 1) * (1 + gauss() * 0.04);
        }
        trueMeans[id] = tm;
        for (const m of MARKETS) {
          if (!m.sport.includes(sport)) continue;
          if (m.positions && !m.positions.includes(p.pos)) continue;
          if (isNBA && teamPlayers[tid].indexOf(id) >= 5 && !["pts", "reb", "ast", "pra", "fg3m", "pr"].includes(m.key)) continue;
          if (!isNBA && p.pos === "WR" && teamPlayers[tid].filter((x) => players[x].pos === "WR").indexOf(id) > 0 && ["rec_long", "two_td", "first_td"].includes(m.key)) continue;
          props.push(...makeProps(sport, m, id, g.id, tm, rand, gauss, teamPlayers, players));
        }
      }
    }
  }

  const slate: Slate = { sport, updatedAt: now.toISOString(), teams, games, players, logs, props, dvp, allowed, dvpTeams, currentSeason };
  const built = { slate, trueMeans };
  cache.set(dayKey, built);
  return built;
}

function makeProps(
  sport: Sport, m: MarketDef, playerId: string, gameId: string, tm: Means,
  rand: () => number, gauss: () => number,
  teamPlayers: Record<string, string[]>, players: Record<string, Player>,
): Prop[] {
  const settings = MOCK_SETTINGS;
  const stats = marketStats(m);
  let probAt: (line: number) => number;
  let mainLine = 0.5;
  if (m.model.type === "none") {
    // first basket / first TD: share of team scoring
    const tid = players[playerId].teamId;
    const mates = teamPlayers[tid];
    const key = sport === "NBA" ? "pts" : "rush_td";
    const val = (id: string) => (sport === "NBA" ? (tmOrZero(id, key, tm, playerId)) : 1);
    const share = sport === "NBA" ? val(playerId) / mates.reduce((a, id) => a + (id === playerId ? val(id) : 15), 0) * 0.5 : Math.max(0.03, ((tm.rush_td ?? 0) + (tm.rec_td ?? 0)) / 4.5);
    probAt = () => Math.min(0.4, share);
  } else {
    const model = buildModel(sport, m, tm, {}, settings, playerId);
    if (!model) return [];
    if (m.binary) {
      probAt = () => noPushProbs(model.at(0.5)).over;
      const p = probAt(0.5);
      if (p < 0.08 || p > 0.92) return [];
    } else {
      if (stats.every((k) => (tm[k] ?? 0) < 0.25)) return [];
      const mean = model.mean;
      let best = 0.5, bestD = 1;
      for (let l = Math.max(0.5, Math.floor(mean) - 8.5); l <= mean + 8.5; l += 1) {
        const d = Math.abs(noPushProbs(model.at(l)).over - 0.5);
        if (d < bestD) { bestD = d; best = l; }
      }
      mainLine = best;
      probAt = (line) => noPushProbs(model.at(line)).over;
    }
  }

  const bias = gauss() * 0.08; // market consensus error vs truth (logit scale)
  const logit = (p: number) => Math.log(p / (1 - p));
  const expit = (x: number) => 1 / (1 + Math.exp(-x));
  const priceBooks = (line: number, alt: boolean): BookPrice[] => {
    const out: BookPrice[] = [];
    for (const b of BOOKS) {
      const avail = alt ? ["draftkings", "fanduel", "betmgm", "caesars", "kalshi"].includes(b.key) && rand() < 0.85 : rand() < (b.type === "sportsbook" ? 0.85 : b.type === "sharp" ? 0.92 : 0.6);
      if (!avail) continue;
      let l = line;
      if (!alt && !m.binary && rand() < 0.15) {
        const step = mainLine > 40 ? 1 : 0.5;
        l = line + (rand() < 0.5 ? -step : step);
        if (l <= 0) l = line;
      }
      const pTrue = probAt(l);
      const noise = gauss() * (b.type === "sharp" ? 0.035 : b.type === "sportsbook" ? 0.12 : 0.07);
      const p = Math.min(0.97, Math.max(0.03, expit(logit(Math.min(0.995, Math.max(0.005, pTrue))) + bias + noise)));
      const vig = b.type === "sharp" ? 0.025 : b.type === "sportsbook" ? 0.045 + rand() * 0.03 + (alt ? 0.03 : 0) : 0.02;
      const oneWay = m.binary && (m.key === "anytime_td" || m.key === "first_td" || m.key === "first_basket" || m.key === "two_td") && b.type === "sportsbook";
      const over = priceFromProb(p, m.model.type === "none" ? 0.25 : vig, b.type);
      const under = oneWay ? null : priceFromProb(1 - p, vig, b.type);
      out.push({
        book: b.key, line: l, over, under,
        liquidity: b.type === "prediction" || b.type === "exchange" ? Math.round((200 + rand() * 4000) / 50) * 50 : undefined,
      });
    }
    return out;
  };

  const out: Prop[] = [];
  const books = priceBooks(mainLine, false);
  if (books.length < 2) return [];
  out.push({ id: `${playerId}:${m.key}:${mainLine}`, playerId, gameId, market: m.key, line: mainLine, alt: false, books });
  const step = ALT_STEP[m.key];
  if (step && !m.binary) {
    for (const k of [-2, -1, 1, 2]) {
      const l = mainLine + k * step;
      if (l <= 0) continue;
      const p = probAt(l);
      if (p < 0.12 || p > 0.88) continue;
      const bks = priceBooks(l, true);
      if (bks.length) out.push({ id: `${playerId}:${m.key}:${l}`, playerId, gameId, market: m.key, line: l, alt: true, books: bks });
    }
  }
  return out;
}

function tmOrZero(id: string, key: string, tm: Means, self: string) {
  return id === self ? tm[key] ?? 0 : 15;
}

/** Re-price odds deterministically per minute to simulate live movement. */
export function tickProps(props: Prop[], tick: number): Prop[] {
  return props.map((p) => {
    let changed = false;
    const books = p.books.map((b) => {
      const r = rng(hashStr(`${p.id}|${b.book}|${tick}`))();
      if (r > 0.04) return b;
      changed = true;
      const dir = r < 0.02 ? 1 : -1;
      const bump = (o: number | null, s: number) => {
        if (o == null) return o;
        let n = o + s * 5;
        if (n > -100 && n < 100) n = s > 0 ? 100 + (n + 100 - 100) : -105;
        return n;
      };
      return { ...b, over: bump(b.over, dir), under: bump(b.under, -dir) };
    });
    return changed ? { ...p, books } : p;
  });
}

export function lineHistory(propId: string, book: string, current: number | null, points = 48): { t: string; over: number | null }[] {
  const r = rng(hashStr(`hist|${propId}|${book}`));
  const out: { t: string; over: number | null }[] = [];
  if (current == null) return out;
  let v = current;
  const now = Date.now();
  for (let i = 0; i < points; i++) {
    out.unshift({ t: new Date(now - i * 30 * 60000).toISOString(), over: v });
    if (r() < 0.25) {
      v += (r() < 0.5 ? -5 : 5);
      if (v > -100 && v < 100) v = v >= 0 ? 100 + (100 + v) : -100 - (100 - Math.abs(v));
    }
  }
  return out;
}

export { marketValue };
