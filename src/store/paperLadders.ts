import { create } from "zustand";
import type { PaperBet } from "@/lib/paper/types";
import type { LadderInput } from "@/lib/paper/ladders";

interface State {
  bets: PaperBet[] | null; // null until loaded
  enabled: boolean;
  load: () => Promise<void>;
  /** Both resolve to an error message, or null when saved. */
  add: (l: LadderInput) => Promise<string | null>;
  remove: (id: string) => Promise<string | null>;
}
const FAILED = "Couldn't save. Try again.";

/** Your ladder rungs on Paper Trades, so the Ladders page can show which ones are already added. */
export const usePaperLadders = create<State>()((set) => {
  const send = async (method: "GET" | "POST" | "DELETE", body?: unknown): Promise<string | null> => {
    try {
      const r = await fetch("/api/paper/ladders", { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      const d = (await r.json().catch(() => null)) as { enabled?: boolean; bets?: PaperBet[]; error?: string } | null;
      if (!r.ok || !d?.bets) return d?.error ?? FAILED;
      set({ bets: d.bets, enabled: d.enabled !== false });
      return null;
    } catch { return FAILED; }
  };
  return {
    bets: null, enabled: false,
    load: async () => { await send("GET"); },
    add: (l) => send("POST", l),
    remove: (id) => send("DELETE", { id }),
  };
});
