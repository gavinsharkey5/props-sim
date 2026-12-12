"use client";
import { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { useApp } from "@/store/app";
import { cx } from "./ui";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const collapsed = useApp((s) => s.sidebarCollapsed);
  const theme = useApp((s) => s.settings.theme ?? "midnight");
  useEffect(() => setReady(true), []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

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
        <main className="min-w-0 flex-1 px-3 pb-10 pt-3 sm:px-5">{ready ? children : <div className="p-8 text-muted">Loading…</div>}</main>
      </div>
    </div>
  );
}
