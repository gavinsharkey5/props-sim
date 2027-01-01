"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/store/app";
import Shell from "./shell/Shell";
import PaperPopup from "./PaperPopup";
import UpdatePopup from "./UpdatePopup";
import UploadProgress from "./UploadProgress";
import { useLoadAccess } from "@/store/access";
import { useAccountSets } from "@/lib/account/client";
import { useAccountLimits } from "@/lib/account/limits";
import { useDailyRollover, usePaperPing } from "@/lib/archive/client";
import { firstVisit } from "@/lib/siteMove";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const theme = useApp((s) => s.settings.theme ?? "midnight");
  useEffect(() => {
    const old = firstVisit(window.location, () => localStorage);
    if (old) window.location.replace(old); // comes straight back, with the settings saved at the old address
    else setReady(true);
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const onLogin = /^\/(login|move)(\/|$)/.test(usePathname()); // no menus, no saved settings needed
  // signed out (session expired or password changed): any API call answering 401 sends you to the sign-in page
  useEffect(() => {
    const w = window as Window & { __psFetch?: boolean };
    if (w.__psFetch) return;
    w.__psFetch = true;
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const res = await orig(input, init);
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (res.status === 401 && /^(\/|https?:\/\/[^/]*\/)api\//.test(url.replace(location.origin, "")) && !url.includes("/api/auth/") && location.pathname !== "/login")
        location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
      return res;
    };
  }, []);
  // ?placed=key,key… (a link from Claude or another device) marks those bets as placed, then tidies the address bar
  useEffect(() => {
    if (!ready || onLogin) return;
    const q = new URLSearchParams(window.location.search);
    const keys = (q.get("placed") ?? "").split(",").map((k) => k.trim()).filter((k) => /^[\w.:-]+\|(over|under)\|-?[\d.]+$/.test(k));
    if (!q.has("placed")) return;
    if (keys.length) {
      const now = Date.now();
      useApp.setState((st) => ({ placed: { ...(st.placed ?? {}), ...Object.fromEntries(keys.map((k) => [k, now])) } }));
    }
    q.delete("placed");
    window.history.replaceState(null, "", window.location.pathname + (q.size ? `?${q}` : ""));
  }, [ready, onLogin]);
  useLoadAccess(ready && !onLogin);
  useDailyRollover(ready && !onLogin);
  useAccountSets(ready && !onLogin);
  useAccountLimits(ready && !onLogin);
  usePaperPing(ready && !onLogin);
  if (onLogin) return <>{children}</>;
  // saved settings live in the browser, so the menus wait for the first client render
  if (!ready) return <div className="p-8 text-muted">Loading…</div>;
  return (
    <>
      <Shell>{children}</Shell>
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--bar-h)+12px)] z-40 flex flex-col gap-3 sm:left-auto sm:right-5 sm:w-[340px] lg:bottom-5"><UpdatePopup /><PaperPopup /></div>
      <UploadProgress />
    </>
  );
}
