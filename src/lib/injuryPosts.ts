/** @UnderdogNBA's and @UnderdogNFL's clear "ruled out" and "available" posts, turned into injury list entries so they work like ESPN's. */
import type { EspnInjury } from "./data/news";

/** What a post settles about one player: for a game on the day it was posted, or for NFL `week`. */
export interface PostStatus { id: string; name: string; team: string; out: boolean; week?: number }
interface StatusPost { id: string; at: string; status?: PostStatus[] }

const et = (t: string | number | Date, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString("en-US", { ...o, timeZone: "America/New_York" });
const day = (t: string | number | Date) => et(t, { year: "numeric", month: "2-digit", day: "2-digit" });

const OUT = "ruled out|out|inactive|will not play|won't play";
const IN = "available to play|available|active|cleared to play|will play|will start";
// without the parentheses, the whole post has to fit: a reporter ("Schefter:"), one or more names, status, day or week, and at most who reported it
const CLEAR = new RegExp(String.raw`^(?:(?:status|injury) alert: |\w+: )?([^:]+?) (?:(?:is|are|has been|have been|officially|listed as|listed|downgraded to) )*(?:(${OUT})|(${IN})) (?:(?:for|on|in) )?(\w+day|tonight|week \d+) ?(?:[.,]? ?(?:per|via|according to)\b.*|\.)?$`, "i");
const LONGEST = 280; // a longer post is never a plain status
const UNSURE = /\b(but|unless|if|emergency|restriction|limit|limited|expected|likely|could|may|might|not expected)\b/i;

/** "Jaxson Hayes (knee) ruled out Wednesday." posted on a Wednesday, or "Darren Waller (knee) inactive for Week 15." Null for anything less certain, or about another day. */
export function readStatus(text: string, at: string): { names: string[]; out: boolean; week?: number } | null {
  if (text.length > LONGEST || UNSURE.test(text)) return null;
  const m = text.replace(/’/g, "'").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").trim().match(CLEAR);
  if (!m) return null;
  const when = m[4].toLowerCase();
  const week = Number(when.match(/^week (\d+)$/)?.[1]) || undefined;
  if (!week && when !== "tonight" && when !== "today" && when !== et(at, { weekday: "long" }).toLowerCase()) return null;
  const names = m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+/).map((s) => s.trim()).filter(Boolean);
  return { names, out: !!m[2], ...(week && { week }) };
}

/**
 * ESPN's list plus the posts about today's games, or about NFL `week`, the one about to be played. Whichever is newer for a player wins, as with two ESPN entries.
 * An empty ESPN list stays empty: that means its feed is broken, and posts alone don't cover everyone.
 */
export function addPosts(list: EspnInjury[], posts: StatusPost[], now: Date, week?: number): EspnInjury[] {
  if (!list.length) return list;
  return [...list, ...posts.flatMap((p) => (p.status ?? []).filter((s) => (s.week ? s.week === week : day(p.at) === day(now)))
    .map((s): EspnInjury => ({ id: `underdog-${p.id}-${s.id}`, status: s.out ? "Out" : "Active", date: p.at, athlete: { id: s.id, displayName: s.name, team: { abbreviation: s.team } } })))];
}
