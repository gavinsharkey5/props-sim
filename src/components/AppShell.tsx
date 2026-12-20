"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import NewsTicker from "./NewsTicker";
import { useApp } from "@/store/app";
import { cx } from "./ui";
import { RailShell, TopNavShell, WorkflowShell } from "./shell/Shells";
import { useDailyRollover, usePaperPing } from "@/lib/archive/client";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const collapsed = useApp((s) => s.sidebarCollapsed);
  const theme = useApp((s) => s.settings.theme ?? "midnight");
  useEffect(() => setReady(true), []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const shell = useApp((s) => s.settings.shell ?? "rail");
  useEffect(() => { document.documentElement.dataset.shell = shell; }, [shell]);
  const onLogin = usePathname() === "/login";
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
  useDailyRollover(ready && !onLogin);
  usePaperPing(ready && !onLogin);
  if (onLogin) return <>{children}</>;
  if (ready && shell === "topnav") return <TopNavShell ready={ready}>{children}</TopNavShell>;
  if (ready && shell === "rail") return <RailShell ready={ready}>{children}</RailShell>;
  if (ready && shell === "workflow") return <WorkflowShell ready={ready}>{children}</WorkflowShell>;

  return (
    <div className="flex min-h-screen">
      {/* desktop sidebar */}
      <aside className={cx("sticky top-0 hidden h-screen shrink-0 border-r border-line bg-panel lg:block", collapsed ? "w-16" : "w-64")}>
        {ready && <Sidebar collapsed={collapsed} />}
      </aside>
      {/* mobile drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setMobileNav(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside className="absolute left-0 top-0 h-full w-72 border-r border-line bg-panel" onClick={(e) => e.stopPropagation()}>
            {ready && <Sidebar collapsed={false} onNavigate={() => setMobileNav(false)} />}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setMobileNav(true)} ready={ready} />
        <main className="min-w-0 flex-1 px-3 pb-10 pt-3 sm:px-5">{ready ? <><NewsTicker />{children}</> : <div className="p-8 text-muted">Loading…</div>}</main>
      </div>
    </div>
  );
}
