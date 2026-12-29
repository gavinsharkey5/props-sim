import { fixAbbr } from "../data/espn";
import { normName } from "../projections";

/** Tonight's five for one team. Confirmed about 30 minutes before tip. */
export interface Lineup { confirmed: boolean; starters: string[] }
/** Team abbreviation -> lineup. */
export type Lineups = Map<string, Lineup>;

interface NbaTeam { teamAbbreviation: string; players?: { playerName: string; position?: string; lineupStatus?: string }[] }
export interface NbaLineupFile { games?: { homeTeam: NbaTeam; awayTeam: NbaTeam }[] }

/** NBA.com's daily lineups file. Starters are the players with a position. */
export function parseNba(d: NbaLineupFile): Lineups {
  const out: Lineups = new Map();
  for (const t of (d.games ?? []).flatMap((g) => [g.homeTeam, g.awayTeam])) {
    const five = (t.players ?? []).filter((p) => p.position);
    out.set(fixAbbr("NBA", t.teamAbbreviation), { confirmed: five.length === 5 && five.every((p) => p.lineupStatus === "Confirmed"), starters: five.map((p) => p.playerName) });
  }
  return out;
}

/** RotoWire's lineups page: the bar over each team turns from yellow (expected) to green (confirmed). */
export function parseRotowire(html: string): Lineups {
  const out: Lineups = new Map();
  for (const box of html.split(/class="lineup__box/).slice(1)) {
    const abbrs = [...box.matchAll(/lineup__abbr"[^>]*>\s*([A-Z]{2,4})/g)].map((m) => m[1]);
    const lists = box.split(/class="lineup__list/).slice(1);
    if (abbrs.length < 2 || lists.length < 2) continue;
    [0, 1].forEach((i) => {
      const five = [...lists[i].matchAll(/class="lineup__player[\s\S]*?<a title="([^"]+)"/g)].slice(0, 5).map((m) => m[1].replace(/&#0?39;|&apos;/g, "'"));
      out.set(fixAbbr("NBA", abbrs[i]), { confirmed: five.length === 5 && /lineup__status is-confirmed/.test(lists[i]), starters: five });
    });
  }
  return out;
}

/** Today's lineups: RotoWire (Gavin's pick), or NBA.com when that fails. Empty when both do, so nothing counts as confirmed. */
export async function fetchLineups(etDate: string): Promise<Lineups> {
  const get = (url: string) => fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r; });
  try {
    const l = parseRotowire(await (await get("https://www.rotowire.com/basketball/nba-lineups.php")).text());
    if (l.size) return l;
    console.warn("RotoWire lineups: none found on the page");
  } catch (e) { console.warn("RotoWire lineups", e); }
  try { return parseNba((await (await get(`https://stats.nba.com/js/data/leaders/00_daily_lineups_${etDate.replace(/-/g, "")}.json`)).json()) as NbaLineupFile); }
  catch (e) { console.warn("NBA.com lineups", e); return new Map(); }
}

export const sameName = (a: string, b: string) => normName(a) === normName(b);

/** One line of a projection file. */
export interface FileRow { playerId: string | null; name: string; team: string; pos?: string; values: Record<string, number> }

/**
 * NBA starters the file has at bench numbers, so the whole team's minutes are off: Joel Embiid, 12/27, missing from the file;
 * DeAndre Jordan, 12/28, starting with 6.4 pts+reb+ast (10 minutes) until after tip. The files have no minutes column.
 */
const STARTER_PRA = 8;
export function surpriseStarters(rows: FileRow[], team: string, starters: string[]): string[] {
  return starters.filter((name) => {
    const r = rows.find((x) => fixAbbr("NBA", x.team) === team && sameName(x.name, name));
    return (r?.values.pts ?? 0) + (r?.values.reb ?? 0) + (r?.values.ast ?? 0) < STARTER_PRA;
  });
}
