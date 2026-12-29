import { useEffect, useState } from "react";
import type { Career } from "./career";
import type { GameLog, Player, Sport } from "./types";

export type Together = "with" | "without";
/** A teammate's games: this season and last in full, plus older ones against today's opponent when those loaded. */
export interface MateGames { logs: GameLog[]; older: boolean }

const played = (g: GameLog) => g.minutes !== 0;

/**
 * Did the teammate play in this game? Null when it can't be said: he may have been on another team then (`now` is
 * his team today), or his older games didn't load.
 */
export function together(g: GameLog, own: string, mate: MateGames, now: string, firstSeason: number, currentSeason: number): Together | null {
  const team = g.teamId ?? own;
  // two teams can't both play the same opponent on one date
  if (mate.logs.some((m) => m.date === g.date && m.oppId === g.oppId && played(m))) return "with";
  if (g.season < firstSeason && !mate.older) return null;
  // he missed it. It only counts if his games around it were for this team
  const on = (m: GameLog) => (m.teamId ?? now) === team;
  const before = mate.logs.filter((m) => m.date < g.date), after = mate.logs.filter((m) => m.date >= g.date); // a game that same day was for another team, or he sat
  const prev = before[before.length - 1], next = after[0];
  const near = [prev, next].filter((m) => m?.season === g.season);
  if (near.length) return near.every(on) ? "without" : null;
  if (g.season === currentSeason) return now === team ? "without" : null; // hasn't played this season
  return prev && on(prev) && (next ? on(next) : now === team) ? "without" : null; // missed that whole season
}

/** Roster for the picker, loaded once it's opened. Undefined while loading, null when it couldn't be loaded. */
export function useRoster(sport: Sport, team: string, open: boolean): Player[] | null | undefined {
  const [got, setGot] = useState<{ team: string; players: Player[] | null }>();
  const have = got?.team === team && !!got.players;
  useEffect(() => {
    if (!open || have) return;
    let on = true;
    fetch(`/api/teammates?${new URLSearchParams({ sport, team })}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ players: Player[] }>) : null)).catch(() => null)
      .then((d) => { if (on) setGot({ team, players: d?.players ?? null }); });
    return () => { on = false; };
  }, [sport, team, open, have]);
  return got?.team === team ? got.players : undefined;
}

const cache = new Map<string, Promise<MateGames | null>>();
function loadMate(sport: Sport, player: string, opp: string): Promise<MateGames | null> {
  const key = `${player}|${opp}`;
  const get = <T,>(url: string) => fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);
  let p = cache.get(key);
  if (!p) {
    p = Promise.all([
      get<{ logs: GameLog[]; missing: boolean }>(`/api/gamelog?${new URLSearchParams({ sport, player })}`),
      get<Career>(`/api/career?${new URLSearchParams({ sport, player, opp })}`),
    ]).then(([log, career]) => {
      if (!log || log.missing) return null; // a missing season would read as games he sat out
      const have = new Set(log.logs.map((g) => g.date));
      const add = (career?.games ?? []).filter((g) => !have.has(g.date));
      return { logs: [...add, ...log.logs].sort((a, b) => a.date.localeCompare(b.date)), older: !!career && !career.missing.length };
    });
    cache.set(key, p);
    void p.then((v) => { if (!v) cache.delete(key); }); // try again next time
  }
  return p;
}

/** Games of each picked teammate, by id. Absent while loading, null when they couldn't be loaded. `sample` has the games of players with no ESPN page. */
export function useMateGames(sport: Sport, ids: string[], opp: string | undefined, sample: Record<string, GameLog[]> | undefined): Record<string, MateGames | null> {
  const [got, setGot] = useState<Record<string, MateGames | null>>({});
  const key = ids.join(",");
  useEffect(() => {
    if (!opp) return;
    let on = true;
    for (const id of key ? key.split(",") : []) {
      if (!/^\w+-\d+$/.test(id)) continue;
      void loadMate(sport, id, opp).then((v) => { if (on) setGot((s) => ({ ...s, [`${id}|${opp}`]: v })); });
    }
    return () => { on = false; };
  }, [sport, key, opp]);
  const out: Record<string, MateGames | null> = {};
  for (const id of ids) {
    if (!/^\w+-\d+$/.test(id)) out[id] = sample?.[id] ? { logs: sample[id], older: true } : null;
    else if (`${id}|${opp}` in got) out[id] = got[`${id}|${opp}`];
  }
  return out;
}
