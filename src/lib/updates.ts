/** A short report for the pop-up in the corner, saved by a scheduled check of the site (not by the site itself). */
export interface SiteUpdate {
  id: string;
  at: string; // ISO
  title: string; // "Odds Check Complete"
  lines: { bold: string; text?: string; tone?: "good" | "bad" }[];
  link?: { href: string; label: string }; // a page of this site
}

export const UPDATES_FILE = "site/updates.json";
const KEEP_MS = 3 * 24 * 3600_000; // older reports are history, not news
const MOST = 3;

const ok = (u: SiteUpdate) => !!u && typeof u.id === "string" && typeof u.title === "string" && Number.isFinite(Date.parse(u.at)) && Array.isArray(u.lines) && u.lines.every((l) => typeof l?.bold === "string");

/** Reports from the last 3 days that this browser hasn't closed, newest first. A broken one is skipped, and links only go to this site. */
export function unseenUpdates(all: SiteUpdate[], closed: string[], now: number): SiteUpdate[] {
  const shut = new Set(closed);
  return (Array.isArray(all) ? all : [])
    .filter((u) => ok(u) && !shut.has(u.id) && now - Date.parse(u.at) < KEEP_MS)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, MOST)
    .map((u) => (u.link && !/^\/(?![/\\])/.test(u.link.href) ? { ...u, link: undefined } : u));
}
