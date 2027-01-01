/** Which games a quarterback started, for the Games Started checkbox on his game log. */
import { useEffect, useState } from "react";
import type { GameLog } from "./types";

export interface Starts { dates: string[]; /** the last day whose starters are known */ through: string }

export const STARTS_WAITING = "His latest game isn't counted yet because its snap counts aren't in.";

/** The games he started, and whether any are too new to know. */
export function onlyStarts<T extends GameLog>(games: T[], s: Starts): { games: T[]; waiting: boolean } {
  const on = new Set(s.dates);
  return { games: games.filter((g) => on.has(g.date)), waiting: games.some((g) => g.date > s.through) };
}

/** Undefined while loading, null when it couldn't be loaded (or he isn't a quarterback). */
export function useStarts(player: string, on: boolean): Starts | null | undefined {
  const [got, setGot] = useState<{ player: string; starts: Starts | null }>();
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch(`/api/starts?${new URLSearchParams({ player })}`)
      .then((r) => (r.ok ? (r.json() as Promise<Starts>) : null)).catch(() => null)
      .then((starts) => { if (live) setGot({ player, starts }); });
    return () => { live = false; };
  }, [player, on]);
  return !on ? null : got?.player === player ? got.starts : undefined;
}
