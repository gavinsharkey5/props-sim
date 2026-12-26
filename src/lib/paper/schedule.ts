/** What the site already holds for a sport, read without spending credits. */
export interface HeldOdds { builtAt: number; fresh: boolean; starts: string[] }

const CLOSING_MS = 60 * 60_000;
const MAX_AGE_MS = 12 * 3600_000;

/**
 * Should a paper run read this sport's odds? Reading old odds re-pulls the whole slate (credits), and the schedule runs
 * every 15 minutes, so only do it when it costs nothing, when a game is about to start (the closing price), or twice a day.
 */
export function shouldReadOdds(held: HeldOdds | null, now: number): boolean {
  if (!held || held.fresh || now - held.builtAt > MAX_AGE_MS) return true;
  return held.starts.some((s) => { const t = Date.parse(s) - now; return t > 0 && t <= CLOSING_MS; });
}
