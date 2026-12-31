import { useEffect, useState } from "react";
import type { UsageGame } from "./usage";

/** A player's snaps and targets by game, this season and last. Undefined while loading, null when it couldn't be loaded. */
export function useUsage(player: string, on: boolean): UsageGame[] | null | undefined {
  const [got, setGot] = useState<{ player: string; games: UsageGame[] | null }>();
  useEffect(() => {
    if (!on) return;
    let live = true;
    // v: raise it when the answer gains a field, so a browser's saved copy without it isn't used
    fetch(`/api/usage?${new URLSearchParams({ player, v: "2" })}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ games: UsageGame[] }>) : null)).catch(() => null)
      .then((d) => { if (live) setGot({ player, games: d?.games ?? null }); });
    return () => { live = false; };
  }, [player, on]);
  return got?.player === player ? got.games : undefined;
}
