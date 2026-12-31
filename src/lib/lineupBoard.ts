/** The Lineups page's games: who starts, and who is out or in doubt. Paper Trades reads the same sources through paper/lineups. */
import { fixAbbr } from "./data/espn";
import { backDate, fetchInjuries, shortInjury, type EspnInjury } from "./data/news";
import { newestEntries } from "./paper/injuries";
import { sameName, type Lineup, type NbaLineupFile } from "./paper/lineups";

/** `status` in ESPN's words (Out, Questionable...); missing for a healthy player. */
export interface LineupPlayer { name: string; pos: string; status?: string; injury?: string; back?: string }
/** `confirmedBy`: set when an Underdog post confirmed it before the lineup source did. */
export interface LineupTeam { abbr: string; confirmed: boolean; confirmedBy?: "Underdog"; confirmedAt?: string; starters: LineupPlayer[]; sidelined: LineupPlayer[] }
/** `time` as the source writes it ("7:30 PM ET"); empty when it doesn't say. */
export interface LineupGame { time: string; away: LineupTeam; home: LineupTeam }
export interface LineupBoard { source: "RotoWire" | "NBA.com"; games: LineupGame[] }

const ROTO_STATUS: Record<string, string> = { Ques: "Questionable", Doubt: "Doubtful", Prob: "Probable", GTD: "Game-Time Decision", Susp: "Suspension", OFS: "Out", IR: "Injured Reserve" };
const text = (s: string) => s.replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();

/** RotoWire's lineups page. In each team's list, everyone under "MAY NOT PLAY" is injured; the ones it hides are out for the season. */
export function parseRotowireBoard(html: string): LineupGame[] {
  return html.split(/class="lineup__box/).slice(1).flatMap((box, i, boxes) => {
    const abbrs = [...box.matchAll(/lineup__abbr"[^>]*>\s*([A-Z]{2,4})/g)].map((m) => m[1]);
    const lists = box.split(/class="lineup__list/).slice(1);
    if (abbrs.length < 2 || lists.length < 2) return [];
    const team = (n: 0 | 1): LineupTeam => {
      const [top, ...rest] = lists[n].split(/MAY NOT PLAY/i);
      const read = (part: string) => part.split(/<li class="lineup__player/).slice(1).flatMap((li): (LineupPlayer & { hidden: boolean })[] => {
        const name = li.match(/<a title="([^"]+)"/)?.[1];
        const status = li.match(/lineup__inj">\s*([^<]+?)\s*</)?.[1];
        return name ? [{ name: text(name), pos: li.match(/lineup__pos"[^>]*>\s*([A-Z/-]+)/)?.[1] ?? "", ...(status && { status: ROTO_STATUS[status] ?? status }), hidden: /^[^">]*\bhide\b/.test(li) }] : [];
      });
      const strip = (list: (LineupPlayer & { hidden: boolean })[]): LineupPlayer[] => list.filter((p) => !p.hidden).map((p) => ({ name: p.name, pos: p.pos, ...(p.status && { status: p.status }) }));
      const starters = strip(read(top)).slice(0, 5);
      return { abbr: fixAbbr("NBA", abbrs[n]), confirmed: starters.length === 5 && /lineup__status is-confirmed/.test(lists[n]), starters, sidelined: strip(read(rest.join(""))) };
    };
    // the tip time sits just above the box, so it is at the end of the piece before it
    const before = i ? boxes[i - 1] : html.slice(0, html.indexOf('class="lineup__box'));
    const time = [...before.matchAll(/lineup__time[^>]*>\s*([^<]*?)\s*</g)].at(-1)?.[1] ?? "";
    return [{ time: /^\d/.test(time) ? time : "", away: team(0), home: team(1) }];
  });
}

/** NBA.com's daily file, the backup. It has no injuries, so those come from ESPN. */
export function parseNbaBoard(d: NbaLineupFile): LineupGame[] {
  const team = (t: NonNullable<NbaLineupFile["games"]>[number]["homeTeam"]): LineupTeam => {
    const five = (t.players ?? []).filter((p) => p.position);
    return { abbr: fixAbbr("NBA", t.teamAbbreviation), confirmed: five.length === 5 && five.every((p) => p.lineupStatus === "Confirmed"), starters: five.map((p) => ({ name: p.playerName, pos: p.position ?? "" })), sidelined: [] };
  };
  return (d.games ?? []).map((g) => ({ time: "", away: team(g.awayTeam), home: team(g.homeTeam) }));
}

/**
 * Adds ESPN's injury ("L ankle sprain") and return date, plus anyone ESPN lists who the lineup source doesn't.
 * The lineup source's own status wins: ESPN says Day-To-Day where RotoWire says Questionable.
 * A confirmed starter is playing, so he gets no tag.
 */
export function addInjuries(games: LineupGame[], list: EspnInjury[], now = Date.now()): LineupGame[] {
  const hurt = newestEntries(list).filter((i) => i.status && i.status !== "Active" && i.athlete?.displayName);
  const team = (t: LineupTeam): LineupTeam => {
    const mine = hurt.filter((i) => fixAbbr("NBA", i.athlete?.team?.abbreviation ?? "") === t.abbr);
    const add = (p: LineupPlayer): LineupPlayer => {
      const i = mine.find((x) => sameName(x.athlete!.displayName!, p.name));
      if (!i) return p;
      const injury = shortInjury(i.details), back = backDate(i.details?.returnDate, now);
      return { ...p, status: p.status ?? i.status, ...(injury && { injury }), ...(back && { back }) };
    };
    const known = [...t.starters, ...t.sidelined];
    const missing = mine.filter((i) => !known.some((p) => sameName(p.name, i.athlete!.displayName!)))
      .map((i): LineupPlayer => ({ name: i.athlete!.displayName!, pos: i.athlete?.position?.abbreviation ?? "" }));
    return { ...t, starters: t.confirmed ? t.starters.map(({ name, pos }) => ({ name, pos })) : t.starters.map(add), sidelined: [...t.sidelined, ...missing].map(add) };
  };
  return games.map((g) => ({ ...g, away: team(g.away), home: team(g.home) }));
}

/** Today's board: RotoWire, or NBA.com when that fails. Null when both do. ESPN failing only costs the injury details. */
export async function fetchBoard(etDate: string): Promise<LineupBoard | null> {
  const get = (url: string) => fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r; });
  const lineups = async (): Promise<LineupBoard | null> => {
    try {
      const games = parseRotowireBoard(await (await get("https://www.rotowire.com/basketball/nba-lineups.php")).text());
      if (games.length) return { source: "RotoWire", games };
      console.warn("RotoWire lineups: none found on the page");
    } catch (e) { console.warn("RotoWire lineups", e); }
    try { return { source: "NBA.com", games: parseNbaBoard(await (await get(`https://stats.nba.com/js/data/leaders/00_daily_lineups_${etDate.replace(/-/g, "")}.json`)).json() as NbaLineupFile) }; }
    catch (e) { console.warn("NBA.com lineups", e); return null; }
  };
  const [board, injuries] = await Promise.all([lineups(), fetchInjuries("NBA").catch((e) => { console.warn("ESPN injuries", e); return [] as EspnInjury[]; })]);
  return board && { ...board, games: addInjuries(board.games, injuries) };
}

/** Just the starting fives by team, for the low projection warnings. */
export const startersByTeam = (games: LineupGame[]): Record<string, Lineup> =>
  Object.fromEntries(games.flatMap((g) => [g.away, g.home]).map((t) => [t.abbr, { confirmed: t.confirmed, starters: t.starters.map((p) => p.name) }]));
