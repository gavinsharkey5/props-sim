const MIN = 60_000;

/** Older than this, prices aren't called live. The usual pace is hourly, so this only happens when pulls have slowed down (NFL between game days) or stopped. */
export const LIVE_FOR = 90 * MIN;

export const isLive = (pulledAt: string, now: number) => now - Date.parse(pulledAt) < LIVE_FOR;

/** "8:08 PM", or "Tue 8:08 PM" when that wasn't today. */
export function pulledTime(iso: string, now: number): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString([], { weekday: "short" })} ${time}`;
}

/** How often an open page asks for new odds. */
export const POLL = MIN;

/** Whether to ask now. Many parts of a page want the odds; one download a minute serves them all. */
export const oddsDue = (askedAt: number | undefined, now: number) => askedAt == null || now - askedAt >= POLL;
