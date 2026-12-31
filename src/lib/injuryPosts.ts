/** @UnderdogNBA's clear "ruled out" and "available" posts, turned into injury list entries so they work like ESPN's. */
import type { EspnInjury } from "./data/news";

/** What a post settles about one player, for a game on the day it was posted. */
export interface PostStatus { id: string; name: string; team: string; out: boolean }
interface StatusPost { id: string; at: string; status?: PostStatus }

const et = (t: string | number | Date, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString("en-US", { ...o, timeZone: "America/New_York" });
const day = (t: string | number | Date) => et(t, { year: "numeric", month: "2-digit", day: "2-digit" });

const OUT = "ruled out|out|inactive|will not play|won't play";
const IN = "available to play|available|active|cleared to play|will play|will start";
// the whole post has to fit: name (injury) status day, and at most who reported it
const CLEAR = new RegExp(String.raw`^(?:(?:status|injury) alert:\s*)?([^:(]+?)\s*(?:\([^)]*\)\s*)?(?:(?:is|has been|officially|listed(?: as)?)\s+)*(?:(${OUT})|(${IN}))\s+(?:(?:for|on)\s+)?(\w+day|tonight)\s*(?:[.,]?\s*\(?(?:per|via|according to)\b.*|\.)?$`, "i");
const UNSURE = /\b(but|unless|if|emergency|restriction|limit|limited|expected|likely|could|may|might|not expected)\b/i;

/** "Jaxson Hayes (knee) ruled out Wednesday." posted on a Wednesday. Null for anything less certain, or about another day. */
export function readStatus(text: string, at: string): { name: string; out: boolean } | null {
  const m = text.replace(/’/g, "'").match(CLEAR);
  if (!m || UNSURE.test(text)) return null;
  const when = m[4].toLowerCase();
  if (when !== "tonight" && when !== "today" && when !== et(at, { weekday: "long" }).toLowerCase()) return null;
  return { name: m[1].trim(), out: !!m[2] };
}

/**
 * ESPN's list plus today's posts. Whichever is newer for a player wins, as with two ESPN entries.
 * An empty ESPN list stays empty: that means its feed is broken, and posts alone don't cover everyone.
 */
export function addPosts(list: EspnInjury[], posts: StatusPost[], now: Date): EspnInjury[] {
  if (!list.length) return list;
  return [...list, ...posts.flatMap((p): EspnInjury[] => (p.status && day(p.at) === day(now)
    ? [{ id: `underdog-${p.id}`, status: p.status.out ? "Out" : "Active", date: p.at, athlete: { id: p.status.id, displayName: p.status.name, team: { abbreviation: p.status.team } } }] : []))];
}
