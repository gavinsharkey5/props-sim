import { useEffect, useState } from "react";
import type { GameLog, Sport } from "./types";

export interface Career { games: GameLog[]; missing: number[] }

/** Adds career games against today's opponent to the recent game log. `older` holds the added ones, which only count in "vs opponent". */
export function mergeCareer(recent: GameLog[], career: GameLog[]): { logs: GameLog[]; older: Set<GameLog> } {
  const have = new Set(recent.map((g) => g.date));
  const add = career.filter((g) => !have.has(g.date));
  return { logs: [...add, ...recent].sort((a, b) => a.date.localeCompare(b.date)), older: new Set(add) };
}

/** Every game a player has had against a team. Undefined while loading, null when it couldn't be loaded. */
export function useCareer(sport: Sport, player: string, opp: string | undefined): Career | null | undefined {
  const key = `${player}|${opp}`;
  const [got, setGot] = useState<{ key: string; career: Career | null }>();
  useEffect(() => {
    if (!opp) return;
    let on = true;
    fetch(`/api/career?${new URLSearchParams({ sport, player, opp })}`)
      .then((r) => (r.ok ? (r.json() as Promise<Career>) : null)).catch(() => null)
      .then((career) => { if (on) setGot({ key, career }); });
    return () => { on = false; };
  }, [key, sport, player, opp]);
  return got?.key === key ? got.career : undefined;
}
