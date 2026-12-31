/** Underdog's injury and lineup posts cut down to "OUT  De'Aaron Fox, Keldon Johnson (hamstring)", for the Lineups page. Display only: Paper Trades reads posts with injuryPosts.ts. */
import { readFive } from "./lineupAlerts";
import { normName, teamAlias } from "./projections";

export interface BriefName { name: string; why?: string }
/** `when`: the day or week it's about, when that isn't the day of the post. `team`: only when it's clear. */
export interface BriefLine { status: string; names: BriefName[]; team?: string; when?: string }
interface Post { id: string; text: string; at: string; teams: string[] }
/** No `lines` means the post is worded some other way, so its own text is shown. */
export type TidyPost<P> = P & { lines?: BriefLine[] };
type Line = BriefLine & { day: string };

const STATUS: [string, string][] = [
  ["Out", "ruled out|out|inactive|will not play|won't play"], ["Doubtful", "doubtful"], ["Questionable", "questionable"], ["Probable", "probable"],
  ["Game-Time Decision", "(?:a )?game[- ]time decision"], ["Available", "available to play|available|active|cleared to play|will play"],
  ["No Practice", "(?:doesn't|does not|didn't|won't|will not) practice|(?:as )?DNP in practice"], ["Limited", "(?:as )?limited in practice"], ["Full Practice", "fully practices|fully practiced|(?:as )?(?:a )?full participant in practice"],
];
const statusOf = (said: string) => STATUS.find(([, words]) => new RegExp(`^(?:${words})$`, "i").test(said))?.[0];
const ANY = STATUS.map(([, words]) => words).join("|");
// the whole post has to fit, so "active but only in case of emergency" keeps its own words
const PLAIN = new RegExp(String.raw`^(?:(?:status|injury) alert: |[\w.]+: )?([^:]+?) (?:(?:is|are|has been|have been|officially|listed as|listed|to be|remains?|downgraded to|upgraded to) )*(${ANY}) (?:again )?(?:(?:for|on|in) )?(\w+day|tonight|week \d+)(?:,? (?:per|via|according to) [\w@.' ]+?)?\.?$`, "i");
const NAME = /^\p{Lu}[\p{L}.'-]*(?: [\p{L}.'-]+){1,3}$/u;
const WHY = / ?\(([^)]*)\)/;
const LONGEST = 280;

const et = (t: string, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString("en-US", { ...o, timeZone: "America/New_York" });
const people = (s: string): BriefName[] | null => {
  const names = s.split(/\s*,\s*(?:and\s+)?(?![^(]*\))|\s+and\s+(?![^(]*\))/).filter(Boolean).map((part) => {
    const why = part.match(WHY)?.[1].trim();
    return { name: part.replace(WHY, "").trim(), ...(why && { why }) };
  });
  return names.length && names.every((n) => NAME.test(n.name)) ? names : null;
};
const dayOf = (said: string | undefined, at: string): Pick<Line, "day" | "when"> => {
  const today = et(at, { weekday: "long" }), w = said?.toLowerCase();
  if (!w || w === "tonight" || w === "today" || w === today.toLowerCase()) return { day: today };
  const day = w[0].toUpperCase() + w.slice(1);
  return { day, when: day.startsWith("Week") ? day : day.slice(0, 3) };
};

/** "Injuries 12/31 SAS: A - Out B - Out CHA: C - Questionable" or "Pelicans injury report Thursday: A (back) - Out". Null unless every word of it is understood. */
function readList(text: string, at: string): Line[] | null {
  const head = text.match(/^(?:injuries (\d+\/\d+):? |[\w .'-]{2,40}? injury report(?: for)? (\w+day): )/i);
  if (!head) return null;
  if (head[1] && head[1] !== et(at, { month: "numeric", day: "numeric" })) return null;
  const when = dayOf(head[2], at), lines: Line[] = [];
  const item = /(?:([A-Z]{2,4}): )?([^:()]{3,40}?)(?: \(([^)]*)\))? - (Out|Doubtful|Questionable|Probable|Available|Active|Game-Time Decision)(?: |$)/y;
  let team: string | undefined, i = head[0].length;
  while (i < text.length) {
    item.lastIndex = i;
    const m = item.exec(text);
    if (!m || !NAME.test(m[2])) return null;
    i = item.lastIndex;
    if (m[1]) team = teamAlias(m[1]);
    const status = statusOf(m[4])!, who = { name: m[2], ...(m[3] && { why: m[3] }) };
    const line = lines.find((l) => l.team === team && l.status === status);
    if (line) line.names.push(who); else lines.push({ status, names: [who], ...(team && { team }), ...when });
  }
  return lines.length ? lines : null;
}

function read(p: Post): Line[] | null {
  const text = p.text.replace(/’/g, "'").replace(/ ?\(via @\w+\)$/, "").trim();
  const only = p.teams.length === 1 ? { team: p.teams[0] } : {};
  const list = readList(text, p.at);
  if (list) return list.map((l) => ({ ...only, ...l }));
  if (text.length > LONGEST) return null;
  const five = readFive(text);
  if (five) return [{ status: "Starting", names: five.names.map((name) => ({ name })), ...only, ...dayOf(five.day, p.at) }];
  const m = text.match(PLAIN), names = m && people(m[1]);
  return m && names ? [{ status: statusOf(m[2])!, names, ...only, ...dayOf(m[3], p.at) }] : null;
}

/**
 * The newest `max` posts about a game's two teams, without what a newer post already says: each player shows once a day, with his latest status.
 * `posts` are newest first.
 */
export function tidyPosts<P extends Post>(posts: P[], sides: string[], max: number): TidyPost<P>[] {
  const seen = new Map<string, { status: string; who: BriefName }>(), out: TidyPost<P>[] = [];
  for (const p of posts) {
    const lines = read(p)?.map((l) => (l.team === "NO" && sides.includes("NOP") ? { ...l, team: "NOP" } : l)) // "NO" is the Saints or the Pelicans
      .filter((l) => !l.team || sides.includes(l.team));
    if (!lines?.length) { out.push(p); continue; } // no lines for either team: something was misread
    const left = lines.map((l): BriefLine => ({
      status: l.status, ...(l.team && { team: l.team }), ...(l.when && { when: l.when }),
      names: l.status === "Starting" ? l.names : l.names.filter((who) => {
        const key = `${normName(who.name)}|${l.day}`, newer = seen.get(key);
        if (!newer) { seen.set(key, { status: l.status, who }); return true; }
        if (newer.status === l.status && !newer.who.why && who.why) newer.who.why = who.why; // the older post said what's wrong
        return false;
      }),
    })).filter((l) => l.names.length);
    if (left.length) out.push({ ...p, lines: left });
  }
  return out.slice(0, max);
}
