"use client";
import NewsTicker from "../NewsTicker";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/store/app";
import { GamesList } from "../Sidebar";
import { SearchBox } from "../TopBar";
import { cx } from "../ui";
import { IChevronDown, IMenu, IStar } from "../icons";
import { AppearanceMenu, Logo, NAV_GROUPS, SportSwitch, useNav, usePageTitle, useSections, type Section } from "./nav";

/* ---------------- shared bits ---------------- */

function SlipCount() {
  const slip = useApp((s) => s.slip);
  const n = Object.keys(slip).length;
  const total = Object.values(slip).reduce((a, p) => a + p.stake, 0);
  return (
    <Link href="/edges" className={cx("hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold sm:flex", n ? "border-pos/50 bg-pos/10 text-pos" : "border-line text-muted hover:text-fg")} title="Bet slip">
      Slip {n}{n ? <span className="font-normal">· ${total}</span> : null}
    </Link>
  );
}

function WatchCount() {
  const n = useApp((s) => s.watchlist.length);
  return (
    <Link href="/watchlist" className="hidden h-8 items-center gap-1 rounded-lg px-2 text-xs text-muted hover:bg-panel-2 hover:text-fg sm:flex" title="Watchlist">
      <IStar className="h-4 w-4 text-yellow-400" filled /> {n}
    </Link>
  );
}

/** Header used by the Rail and Workflow layouts: page title, search, slip, appearance. */
function PageHeader({ onMenu, ready }: { onMenu: () => void; ready: boolean }) {
  const { title, sub } = usePageTitle();
  const sport = useApp((s) => s.sport);
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-line bg-bg/90 px-3 backdrop-blur sm:px-5">
      <button className="rounded-lg p-2 text-muted hover:bg-panel-2 lg:hidden" onClick={onMenu} aria-label="Menu"><IMenu className="h-5 w-5" /></button>
      <div className="min-w-0 shrink-0">
        <div className="flex items-baseline gap-2">
          <h1 className="truncate text-[17px] font-bold">{title}</h1>
          <span className="rounded bg-panel-2 px-1.5 py-0.5 text-[10px] font-bold text-muted">{sport}</span>
        </div>
        {sub && <div className="hidden truncate text-[11px] text-dim sm:block">{sub}</div>}
      </div>
      <SearchBox ready={ready} className="ml-auto max-w-md" />
      <div className="flex items-center gap-1.5">
        <SlipCount />
        <WatchCount />
        <AppearanceMenu />
      </div>
    </header>
  );
}

function MobileDrawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <aside className="absolute left-0 top-0 h-full w-72 border-r border-line bg-panel" onClick={(e) => e.stopPropagation()}>{children}</aside>
    </div>
  );
}

/* ---------------- Top Nav ---------------- */

export function TopNavShell({ children, ready }: { children: React.ReactNode; ready: boolean }) {
  const items = useNav();
  const [gamesOpen, setGamesOpen] = useState(false);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-panel/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1680px] items-center gap-4 px-3 sm:px-5">
          <Link href="/edges"><Logo /></Link>
          <nav className="no-scrollbar hidden h-full min-w-0 items-stretch gap-1 overflow-x-auto lg:flex">
            {items.filter((i) => i.key !== "settings").map((i) => (
              <button key={i.key} onClick={i.go} className={cx("relative flex items-center gap-1.5 whitespace-nowrap px-2.5 text-[13px] font-medium", i.active ? "text-fg" : "text-muted hover:text-fg")}>
                <span className="hidden xl:inline">{i.icon}</span>{i.key === "edges" ? i.label : i.short === "Proj" ? "Projections" : i.label}
                {i.count ? <span className="rounded bg-line px-1 text-[10px]">{i.count}</span> : null}
                {i.active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-pos" />}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <SportSwitch />
            <button onClick={() => setGamesOpen((o) => !o)} className={cx("hidden h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-medium lg:flex", gamesOpen ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")}>
              Games <IChevronDown className={cx("h-3.5 w-3.5", gamesOpen && "rotate-180")} />
            </button>
            <SearchBox ready={ready} className="hidden w-60 flex-none md:block" />
            <SlipCount />
            <AppearanceMenu />
            {items.filter((i) => i.key === "settings").map((i) => (
              <button key={i.key} onClick={i.go} className={cx("rounded-lg p-2", i.active ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")} title="Settings">{i.icon}</button>
            ))}
          </div>
        </div>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto border-t border-line px-3 py-1.5 lg:hidden">
          {items.map((i) => (
            <button key={i.key} onClick={i.go} className={cx("whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] font-medium", i.active ? "bg-panel-2 text-fg" : "text-muted")}>{i.key === "edges" ? i.label : i.label}</button>
          ))}
        </nav>
        {gamesOpen && (
          <div className="border-t border-line">
            <div className="mx-auto max-w-[1680px] px-3 py-2 sm:px-5">
              <GamesList className="grid max-h-none grid-cols-2 gap-1 space-y-0 overflow-visible px-0 pb-0 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6" />
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto w-full min-w-0 max-w-[1680px] flex-1 px-3 pb-10 pt-4 sm:px-5">{ready ? <><NewsTicker />{children}</> : <div className="p-8 text-muted">Loading…</div>}</main>
    </div>
  );
}

/* ---------------- Section tabs (the "rail" layout) ---------------- */

function SectionButton({ s }: { s: Section }) {
  return (
    <button onClick={s.go} title={s.label} aria-current={s.active ? "page" : undefined}
      className={cx("relative flex w-full flex-col items-center gap-1 rounded-lg py-2.5 text-[11px] font-semibold", s.active ? "bg-pos/10 text-pos" : "text-muted hover:bg-panel-2/60 hover:text-fg")}>
      {s.active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-pos" />}
      <span className="[&>svg]:h-5 [&>svg]:w-5">{s.icon}</span>
      {s.label}
    </button>
  );
}

/** Player cards only: show or hide the Top plays / Stars panel. */
function AsideToggle() {
  const off = useApp((s) => !!s.grid.pvAsideOff);
  const setGrid = useApp((s) => s.setGrid);
  return (
    <button onClick={() => setGrid({ pvAsideOff: !off })} className={cx("hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium min-[1440px]:flex", off ? "border-line text-muted hover:text-fg" : "border-pos/40 bg-pos/10 text-pos")} title="Show or hide the Top plays / Stars panel">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M10 2.5v11" /></svg>
      Side panel
    </button>
  );
}

export function RailShell({ children, ready }: { children: React.ReactNode; ready: boolean }) {
  const sections = useSections();
  const [drawer, setDrawer] = useState(false);
  const cur = sections.find((s) => s.active);
  const onCards = !!cur?.tabs.find((t) => t.key === "player" && t.active);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[84px] shrink-0 flex-col items-center gap-2 border-r border-line bg-panel px-2 py-3 lg:flex">
        <Link href="/" className="mb-2"><Logo compact /></Link>
        <nav className="flex w-full flex-1 flex-col gap-1">
          {sections.filter((s) => s.key !== "settings").map((s) => <SectionButton key={s.key} s={s} />)}
        </nav>
        {sections.filter((s) => s.key === "settings").map((s) => <SectionButton key={s.key} s={s} />)}
      </aside>
      <MobileDrawer open={drawer} onClose={() => setDrawer(false)}><WorkflowNav onNavigate={() => setDrawer(false)} /></MobileDrawer>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur">
          <div className="flex h-14 items-center gap-3 px-3 sm:px-5">
            <button className="rounded-lg p-2 text-muted hover:bg-panel-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Menu"><IMenu className="h-5 w-5" /></button>
            <SportSwitch />
            <SearchBox ready={ready} className="ml-auto max-w-md" />
            <div className="flex items-center gap-1.5">
              {onCards && <AsideToggle />}
              <SlipCount />
              <WatchCount />
              <AppearanceMenu />
            </div>
          </div>
          {cur && cur.tabs.length > 0 && (
            <nav className="no-scrollbar flex gap-2 overflow-x-auto px-3 pb-3 pt-0.5 sm:px-5" aria-label={`${cur.label} pages`}>
              {cur.tabs.map((t) => (
                <button key={t.key} onClick={t.go} aria-current={t.active ? "page" : undefined}
                  className={cx("flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 text-[13px] font-semibold transition-colors",
                    t.active ? "border-pos/50 bg-pos/15 text-pos" : "border-line bg-panel text-muted hover:border-line-2 hover:text-fg")}>
                  {t.icon && <span className="flex [&>svg]:h-4 [&>svg]:w-4">{t.icon}</span>}
                  {t.label}
                </button>
              ))}
            </nav>
          )}
        </header>
        <main className="min-w-0 flex-1 px-3 pb-10 pt-4 sm:px-5">{ready ? <><NewsTicker />{children}</> : <div className="p-8 text-muted">Loading…</div>}</main>
      </div>
    </div>
  );
}

/* ---------------- Workflow sidebar ---------------- */

function WorkflowNav({ onNavigate }: { onNavigate?: () => void }) {
  const items = useNav(onNavigate);
  const sport = useApp((s) => s.sport);
  const sets = useApp((s) => s.projectionSets);
  const activeId = useApp((s) => s.activeSet[sport]);
  const active = sets.find((x) => x.id === activeId);
  const slip = useApp((s) => s.slip);
  const nSlip = Object.keys(slip).length;
  const [gamesOpen, setGamesOpen] = useState(false);
  const hint: Record<string, React.ReactNode> = {
    edges: nSlip ? <span className="text-pos">{nSlip} in slip</span> : null,
    projections: active ? <span className="truncate text-pos">{active.name}</span> : <span className="text-warn">None loaded</span>,
  };
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <Link href="/edges" onClick={onNavigate} className="flex h-14 items-center border-b border-line px-4"><Logo /></Link>
      <div className="px-3 pt-3"><SportSwitch onNavigate={onNavigate} /></div>
      <nav className="space-y-4 overflow-y-auto px-2 pt-4">
        {NAV_GROUPS.map((g) => (
          <div key={g.key}>
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-dim">{g.label}</div>
            {items.filter((i) => i.group === g.key).map((i) => (
              <button key={i.key} onClick={i.go} className={cx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm", i.active ? "bg-panel-2 font-semibold text-fg" : "text-muted hover:bg-panel-2 hover:text-fg")}>
                <span className={i.active ? "text-pos" : ""}>{i.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block">{i.label}</span>
                  {hint[i.key] && <span className="block truncate text-[11px] font-normal">{hint[i.key]}</span>}
                </span>
                {i.count ? <span className="rounded bg-line px-1.5 text-[10px]">{i.count}</span> : null}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-line">
        <button onClick={() => setGamesOpen((o) => !o)} className="flex items-center justify-between px-5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-dim hover:text-fg">
          Today&apos;s games <IChevronDown className={cx("h-3.5 w-3.5", gamesOpen && "rotate-180")} />
        </button>
        {gamesOpen && <GamesList />}
      </div>
    </div>
  );
}

export function WorkflowShell({ children, ready }: { children: React.ReactNode; ready: boolean }) {
  const [drawer, setDrawer] = useState(false);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-line bg-panel lg:block">{ready && <WorkflowNav />}</aside>
      <MobileDrawer open={drawer} onClose={() => setDrawer(false)}><WorkflowNav onNavigate={() => setDrawer(false)} /></MobileDrawer>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader onMenu={() => setDrawer(true)} ready={ready} />
        <main className="min-w-0 flex-1 px-3 pb-10 pt-4 sm:px-5">{ready ? <><NewsTicker />{children}</> : <div className="p-8 text-muted">Loading…</div>}</main>
      </div>
    </div>
  );
}
