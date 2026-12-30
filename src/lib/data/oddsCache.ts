/**
 * The odds every server shares. Each server keeps a copy in memory, but checks the saved copy's version on every read, so
 * a pull made by one server (or by the Refresh button) shows up on all of them. No Odds API or Next code here, so it can be tested.
 */
import type { Prop, Sport } from "../types";
import type { OddsMeta, SlateBase } from "./provider";

export interface Built {
  slate: SlateBase; props: Prop[];
  builtAt: number; // last full-slate pull (drives the hourly schedule)
  lastPull?: number; // last pull of any kind, incl. single-game pulls (shown as "Prices as of")
  gameAt?: Record<string, number>; // per game: when prices last came back for it
  triedAt?: Record<string, number>; // per game: last attempt, so a failed pull waits its turn without looking fresh
  meta?: OddsMeta;
  /** true only when the build really found an empty slate (no events in the window), not a failed lookup */
  trulyEmpty?: boolean;
}

const MIN = 60_000;
/** Below this many credits, go back to the slow pace so the month doesn't run dry. */
export const LOW_CREDITS = 250_000;

/** How often to pull a game that starts in `ms`. Infinity: the hourly full pull is enough. */
export function pullEvery(sport: Sport, ms: number, credits?: number): number {
  if (ms <= 0) return Infinity;
  if (credits != null && credits < LOW_CREDITS) return ms <= (sport === "NFL" ? 180 : 60) * MIN ? 15 * MIN : Infinity;
  return ms <= 60 * MIN ? 2 * MIN : ms <= 240 * MIN ? 5 * MIN : Infinity;
}

const etDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

const isTuesday = (t: number) => new Date(t).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" }) === "Tue";
const HOUR = 60 * MIN, SLOW = 12 * HOUR;

/** How far ahead a full pull looks: a week for NFL, so the whole slate stays up, and 36 hours for the rest. */
export const horizon = (sport: Sport): number => (sport === "NFL" ? 7 * 24 : 36) * HOUR;

/** NFL games more than 36 hours away that a scheduled full pull leaves alone: their lines last 12 hours, and all of Tuesday. */
export function farHeld(b: Built, now: number): Set<string> {
  if (b.slate.sport !== "NFL") return new Set();
  return new Set(b.slate.games.filter((g) => {
    const at = b.gameAt?.[g.id];
    return at && Date.parse(g.start) - now > 36 * HOUR && (isTuesday(now) || now - at < SLOW);
  }).map((g) => g.id));
}

/** How long a full pull lasts. NFL is hourly only on days with a game (Eastern time), off on other Tuesdays, and 12 hours on the rest. */
export function fullEvery(b: Built, now: number, hourly: number): number {
  if (b.slate.sport !== "NFL" || b.slate.games.some((g) => etDay(Date.parse(g.start)) === etDay(now))) return hourly;
  if (!b.builtAt) return hourly; // nothing loaded yet
  if (isTuesday(now)) return Infinity;
  return Math.max(hourly, SLOW);
}

/** Games whose prices are older than their pace allows. */
export function dueGames(b: Built, now: number): string[] {
  return b.slate.games
    .filter((g) => now - Math.max(b.gameAt?.[g.id] ?? b.builtAt, b.triedAt?.[g.id] ?? 0) >= pullEvery(b.slate.sport, Date.parse(g.start) - now, b.meta?.creditsRemaining))
    .map((g) => g.id);
}

/** `base` with the given games' lines taken from `from`. */
function splice(base: Built, from: Built, ids: Set<string>): Built {
  const triedAt = { ...base.triedAt };
  for (const [id, t] of Object.entries(from.triedAt ?? {})) triedAt[id] = Math.max(t, triedAt[id] ?? 0);
  const at = (b: Built) => b.lastPull ?? b.builtAt;
  const meta = (at(from) > at(base) ? from.meta : base.meta) ?? base.meta ?? from.meta; // credits left: the later pull knows best
  if (!ids.size) return { ...base, triedAt, meta };
  // only these games' players come along, and the later pull's details win: older lines can be carried onto a newer slate
  const later = at(from) > at(base), who = new Set(from.props.filter((p) => ids.has(p.gameId)).map((p) => p.playerId));
  const join = <T,>(b: Record<string, T>, f: Record<string, T>) => {
    const some = Object.fromEntries(Object.entries(f).filter(([id]) => who.has(id)));
    return later ? { ...b, ...some } : { ...some, ...b };
  };
  return {
    ...base,
    props: [...base.props.filter((p) => !ids.has(p.gameId)), ...from.props.filter((p) => ids.has(p.gameId))],
    slate: {
      ...base.slate,
      games: base.slate.games.map((g) => (later && ids.has(g.id) && from.slate.games.find((x) => x.id === g.id)) || g),
      players: join(base.slate.players, from.slate.players),
      logs: join(base.slate.logs, from.slate.logs),
      teams: { ...from.slate.teams, ...base.slate.teams },
    },
    lastPull: Math.max(at(base), at(from)),
    gameAt: { ...base.gameAt, ...Object.fromEntries([...ids].map((id) => [id, from.gameAt![id]])) },
    triedAt,
    meta,
  };
}

/** Two copies of the same sport: the newer full pull, with each game's newest lines. */
export function newest(a: Built, b: Built): Built {
  const [base, other] = a.builtAt >= b.builtAt ? [a, b] : [b, a];
  return splice(base, other, new Set(base.slate.games.map((g) => g.id).filter((id) => (other.gameAt?.[id] ?? 0) > (base.gameAt?.[id] ?? 0))));
}

export interface OddsStore {
  /** Changes whenever the saved copy does. Null: nothing saved. */
  version(): Promise<string | null>;
  read(): Promise<Built | null>;
  /** Resolves to the new version. */
  write(b: Built): Promise<string | null>;
}

const RETRY = 5 * MIN; // after a full pull that failed

export function createOddsCache(o: {
  store: OddsStore | null;
  /** All games, or only these. Games in `skip` are listed without being pulled. Games that came back without prices have no `gameAt`. */
  build: (only?: Set<string>, skip?: Set<string>) => Promise<Built>;
  /** Usual time between full pulls (see fullEvery). */
  ttl: () => number;
}) {
  let cur: Built | null = null;
  let seen: string | null = null;
  let retryAt = 0;
  let busy: Promise<Built> | null = null;

  /** The newest copy any server has, without spending credits. */
  async function peek(): Promise<Built | null> {
    if (!o.store) return cur;
    const v = await o.store.version().catch(() => null);
    if (cur && (v == null || v === seen)) return cur;
    const saved = await o.store.read().catch(() => null);
    if (saved) { cur = cur ? newest(saved, cur) : saved; seen = v; }
    return cur;
  }

  /** Save without undoing what another server saved while we were pulling. */
  async function save(b: Built): Promise<Built> {
    const other = await peek();
    const next = other ? newest(b, other) : b;
    cur = next;
    if (o.store) seen = await o.store.write(next).catch((e) => { console.warn("odds cache write failed", e); return seen; });
    return next;
  }

  /** Games in `skip` keep the lines they have: save() carries them over. */
  async function full(skip = new Set<string>()): Promise<Built> {
    const b = await o.build(undefined, skip);
    const allSkipped = b.slate.games.length > 0 && b.slate.games.every((g) => skip.has(g.id));
    // a build with no props is only kept when the slate really is empty (no games in the window);
    // otherwise an Odds API / ESPN hiccup would replace a good slate with an empty one for an hour
    if (b.props.length || allSkipped || (!b.slate.games.length && b.trulyEmpty)) { retryAt = 0; return save(b); }
    retryAt = Date.now() + RETRY;
    return (cur ??= { ...b, builtAt: 0 });
  }

  async function pull(old: Built, ids: string[]): Promise<Built> {
    const part = await o.build(new Set(ids));
    const now = Date.now();
    return save(splice(old, { ...part, triedAt: Object.fromEntries(ids.map((id) => [id, now])) }, new Set(ids.filter((id) => part.gameAt?.[id]))));
  }

  const run = (f: () => Promise<Built>) => {
    const p = f().finally(() => { if (busy === p) busy = null; });
    return (busy = p);
  };

  function get(): Promise<Built> {
    return busy ?? run(async () => {
      const b = await peek(), now = Date.now();
      if (!b || (now - b.builtAt >= fullEvery(b, now, o.ttl()) && now >= retryAt)) return full(b ? farHeld(b, now) : undefined);
      const due = dueGames(b, now);
      if (!due.length) return b;
      return pull(b, due).catch((e) => {
        console.warn("game odds pull failed", e);
        return (cur = { ...b, triedAt: { ...b.triedAt, ...Object.fromEntries(due.map((id) => [id, now])) } });
      });
    });
  }

  return {
    get, peek,
    async refresh(): Promise<Built> {
      await busy?.catch(() => {});
      return run(() => full());
    },
    /** Pull one game now. Throws when no prices came back. */
    async refreshGame(id: string): Promise<Built> {
      const old = await get();
      if (!old.slate.games.some((g) => g.id === id)) throw new Error("game not on the slate");
      await busy?.catch(() => {});
      const at = Date.now();
      const b = await run(async () => pull((await peek()) ?? old, [id]));
      if ((b.gameAt?.[id] ?? 0) < at) throw new Error("No odds came back for this game. Try again in a minute.");
      return b;
    },
  };
}
