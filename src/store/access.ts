"use client";
import { useEffect } from "react";
import { create } from "zustand";

const KEY = "propsim-edges", OWNER = "propsim-owner";
const saved = (key: string) => { try { return typeof window !== "undefined" && localStorage.getItem(key) === "1"; } catch { return false; } };

/** Whether this user sees edges made from the default (last-10) averages. The server decides, from EDGE_USERS. `canRefresh`: sees the credits left and can re-pull odds, from REFRESH_USERS. `owner`: sees the owner's own extras, from OWNER_USERS. */
export const useAccess = create<{ defaultEdges: boolean; canRefresh: boolean; owner: boolean }>()(() => ({ defaultEdges: saved(KEY), canRefresh: false, owner: saved(OWNER) }));

/** Ask once after sign-in. The last answer is kept so pages don't jump while it loads. */
export function useLoadAccess(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: { defaultEdges?: boolean; canRefresh?: boolean; owner?: boolean } | null) => {
      if (!d) return;
      const on = d.defaultEdges === true;
      useAccess.setState({ defaultEdges: on, canRefresh: d.canRefresh === true, owner: d.owner === true });
      try { localStorage.setItem(KEY, on ? "1" : "0"); localStorage.setItem(OWNER, d.owner === true ? "1" : "0"); } catch { /* storage blocked: asked again next time */ }
    }).catch(() => null);
  }, [ready]);
}
