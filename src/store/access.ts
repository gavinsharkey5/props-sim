"use client";
import { useEffect } from "react";
import { create } from "zustand";

const KEY = "propsim-edges";
const saved = () => { try { return typeof window !== "undefined" && localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** Whether this user sees edges made from the default (last-10) averages. The server decides, from EDGE_USERS. `canRefresh`: sees the credits left and can re-pull odds, from REFRESH_USERS. */
export const useAccess = create<{ defaultEdges: boolean; canRefresh: boolean }>()(() => ({ defaultEdges: saved(), canRefresh: false }));

/** Ask once after sign-in. The last answer is kept so pages don't jump while it loads. */
export function useLoadAccess(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: { defaultEdges?: boolean; canRefresh?: boolean } | null) => {
      if (!d) return;
      const on = d.defaultEdges === true;
      useAccess.setState({ defaultEdges: on, canRefresh: d.canRefresh === true });
      try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* storage blocked: asked again next time */ }
    }).catch(() => null);
  }, [ready]);
}
