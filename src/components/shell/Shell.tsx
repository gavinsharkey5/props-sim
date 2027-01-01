"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAccess } from "@/store/access";
import { useApp } from "@/store/app";
import { usePinchFit } from "@/lib/usePinchFit";
import NewsTicker from "../NewsTicker";
import UploadStatusLine from "../UploadStatusLine";
import GamesList from "../GamesList";
import SearchBox from "../SearchBox";
import { Slip } from "../edges/common";
import Shine from "../Shine";
import ParlaySlipCard, { useParlay } from "../ParlaySlipCard";
import FitRow from "../FitRow";
import { PhoneNumber } from "../plays/common";
import { cx } from "../ui";
import { IChevronDown, IMenu, ISettings, IStar } from "../icons";
import BankrollMenu from "./BankrollMenu";
import OddsRefresh from "./OddsRefresh";
import { AppearanceMenu, LookOptions, Logo, SignedIn, SportSwitch, useSections, type Section } from "./nav";

/** Pages whose toolbar already has a search that filters the list in place. */
const OWN_SEARCH = ["/", "/cards", "/ladders", "/td", "/parlays", "/odds"];

/** Bet slip button in the header, on every page; opens your parlay and single bets over the page. */
function SlipMenu() {
  const slip = useApp((s) => s.slip);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const parlay = useParlay();
  const canRefresh = useAccess((s) => s.canRefresh); // phones: the Refresh button needs the room
  const singles = Object.keys(slip).length;
  const legs = parlay?.legs.length ?? 0;
  const total = Object.values(slip).reduce((a, p) => a + p.stake, 0);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", away);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("mousedown", away); };
  }, [open]);
  return (
    <div ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} title={legs ? `Your parlay: ${legs} leg${legs === 1 ? "" : "s"}${singles ? `, plus ${singles} single bet${singles === 1 ? "" : "s"}` : ""}` : "Bet slip"}
        className={cx("flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold", legs > 0 && "gold-slip", legs > 1 && "gold-glow", legs || singles ? "border-line-2 bg-panel-2 text-strong" : "border-line text-muted hover:text-fg")}>
        <Shine n={legs} />{legs ? <><span className="max-sm:hidden">Your </span>Parlay {legs}{singles > 0 && ` +${singles}`}</> : <span><span className={canRefresh ? "max-sm:hidden" : "max-[359px]:hidden"}>Bet </span>Slip {singles}</span>}{singles ? <span className="hidden font-normal sm:inline">· ${total}</span> : null}
      </button>
      {open && <div className={cx("absolute right-3 top-14 z-50 max-h-[calc(var(--view-h,100vh)-72px)] w-[min(400px,calc(100vw-24px))] overflow-y-auto rounded-xl shadow-2xl sm:right-5", legs > 1 && "gold-glow")}><div className="space-y-2"><ParlaySlipCard onLeave={() => setOpen(false)} />{(singles > 0 || !parlay) && <Slip />}</div></div>}
    </div>
  );
}

function WatchCount() {
  const n = useApp((s) => s.watchlist.length);
  return (
    <Link href="/watchlist" className="hidden h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-2 text-xs tabular-nums text-muted hover:bg-panel-2 hover:text-fg sm:flex sm:order-3" title="Watchlist" aria-label={`Watchlist, ${n}`}>
      <IStar className={cx("h-4 w-4", n > 0 && "text-yellow-400")} filled={n > 0} />{n > 0 && n}
    </Link>
  );
}

/** Computers: a group of pages (Bet, Research...) in the top row. Click for its first page, or point at it to pick any page. */
function GroupLink({ s }: { s: Section }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }}>
      <Link href={s.href} onClick={() => setOpen(false)} aria-haspopup="true" aria-expanded={open}
        className={cx("flex h-9 items-center gap-1 rounded-lg px-3 text-[14px]", s.active ? "bg-panel-2 font-semibold text-strong" : "font-medium text-muted hover:bg-panel-2/60 hover:text-fg")}>
        {s.label}<IChevronDown className={cx("h-3.5 w-3.5 opacity-60 transition-transform", open && "rotate-180")} />
      </Link>
      {open && (
        <div className="absolute left-0 top-full z-50 pt-1.5">
          <div className="w-48 rounded-xl border border-line-2 bg-panel p-1.5 shadow-2xl">
            {s.tabs.map((t) => (
              <Link key={t.key} href={t.href} onClick={() => setOpen(false)} aria-current={t.active ? "page" : undefined}
                className={cx("flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] [&>svg]:h-[18px] [&>svg]:w-[18px]", t.active ? "bg-panel-2 font-semibold text-strong" : "font-medium text-muted hover:bg-panel-2 hover:text-fg")}>
                {t.icon}{t.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Phones and tablets: the same page groups as computers, as green and lime tabs. Tap one to pick any of its pages. */
function GroupTabs({ sections }: { sections: Section[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", away); };
  }, [open]);
  return (
    <nav ref={ref} className="order-1 flex w-full gap-1.5 sm:order-3 lg:hidden" aria-label="Page groups">
      {sections.map((s, i) => (
        <div key={s.key} className="relative flex-auto">
          <button onClick={() => setOpen((o) => (o === s.key ? null : s.key))} aria-expanded={open === s.key} data-active={s.active || undefined}
            className={cx("page-tab flex h-9 w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1.5 text-[13px] font-semibold max-[359px]:gap-0.5 max-[359px]:px-1 max-[359px]:text-[12px]", s.active ? "text-strong" : "text-muted")}>
            {s.label}<IChevronDown className={cx("h-3.5 w-3.5 shrink-0 opacity-70 transition-transform", open === s.key && "rotate-180")} />
          </button>
          {open === s.key && (
            // the right half opens leftward, so the list stays on the screen
            <div className={cx("absolute top-full z-50 mt-1.5 max-h-[calc(var(--view-h,100vh)-120px)] w-52 overflow-y-auto rounded-xl border border-line-2 bg-panel p-1.5 shadow-2xl", i < sections.length / 2 ? "left-0" : "right-0")}>
              {s.tabs.map((t) => (
                <Link key={t.key} href={t.href} onClick={() => setOpen(null)} aria-current={t.active ? "page" : undefined}
                  className={cx("flex h-11 items-center gap-3 rounded-lg px-2.5 text-[14px] [&>svg]:h-[18px] [&>svg]:w-[18px]", t.active ? "bg-panel-2 font-semibold text-strong" : "font-medium text-muted hover:bg-panel-2 hover:text-fg")}>
                  {t.icon}{t.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}

/** Phone header: what 1 unit is worth for this sport, in dollars. The same number as on Settings. */
function UnitBox() {
  const sport = useApp((s) => s.sport);
  const flatStakes = useApp((s) => s.settings.flatStakes);
  const setSettings = useApp((s) => s.setSettings);
  return (
    <label title={`1 unit for ${sport}, in dollars`} className="mx-auto flex h-9 shrink-0 cursor-text items-center gap-1.5 rounded-lg border border-line bg-panel pl-2.5 pr-1.5 text-[11px] font-semibold text-muted focus-within:border-muted sm:hidden">
      1u
      <span className="flex h-7 items-center rounded-md bg-line pl-2 pr-1 text-[14px] text-fg">$<PhoneNumber key={sport} label={`1 unit for ${sport}, in dollars`} value={flatStakes?.[sport] ?? 20} min={1} step={5} onChange={(v) => setSettings({ flatStakes: { ...flatStakes, [sport]: v } })} className="p-0 text-left" style={(t) => ({ width: `calc(${Math.min(6, Math.max(2, t.length))}ch + 6px)` })} /></span>
    </label>
  );
}

/** Phone menu groups. Any page not listed here lands in Model, so a new page can't go missing. */
const MENU_GROUPS: { label: string; keys: string[] | null }[] = [
  { label: "Today's Bets", keys: ["plays", "player", "ladders", "board", "td", "parlays", "compare", "watchlist", "calculator"] },
  { label: "Research", keys: ["lineups", "props", "odds", "simulator"] },
  { label: "Model", keys: null },
];
const MENU_LISTED = MENU_GROUPS.flatMap((g) => g.keys ?? []);

/** Phone menu: every page from the shared list, grouped by what you're doing, plus today's games. */
function MobileMenu({ sections, onClose }: { sections: Section[]; onClose: () => void }) {
  const sport = useApp((s) => s.sport);
  const active = useApp((s) => s.projectionSets.find((x) => x.id === s.activeSet[sport] && !x.sample));
  const nSlip = useApp((s) => Object.keys(s.slip).length);
  const nWatch = useApp((s) => s.watchlist.length);
  const [gamesOpen, setGamesOpen] = useState(false);
  const gamesRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (gamesOpen) gamesRef.current?.scrollIntoView({ block: "start" }); }, [gamesOpen]);
  const pages = sections.flatMap((s): { key: string; label: string; icon: React.ReactNode; href: string; active: boolean }[] => (s.tabs.length ? s.tabs : [s]));
  const hint: Record<string, React.ReactNode> = {
    plays: nSlip ? <span className="text-pos">{nSlip} in slip</span> : null,
    projections: active ? <span className="text-pos">{active.name}</span> : <span className="text-muted">Last 10 Avg</span>,
  };
  return (
    <div className="fixed inset-0 z-50 lg:hidden" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <aside className="absolute left-0 top-0 flex h-full w-72 flex-col border-r border-line bg-panel" onClick={(e) => e.stopPropagation()}>
        <Link href="/" onClick={onClose} className="flex h-14 shrink-0 items-center border-b border-line px-4"><Logo /></Link>
        <div className="min-h-0 flex-1 overflow-y-auto pt-4">
          <nav className="space-y-4 px-2" aria-label="All pages">
            {MENU_GROUPS.map((g) => (
              <div key={g.label}>
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-dim">{g.label}</div>
                {(g.keys ? g.keys.flatMap((k) => pages.filter((t) => t.key === k)) : pages.filter((t) => !MENU_LISTED.includes(t.key))).map((t) => (
                  <Link key={t.key} href={t.href} onClick={onClose} aria-current={t.active ? "page" : undefined}
                    className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm", t.active ? "bg-panel-2 font-semibold text-fg" : "text-muted hover:bg-panel-2 hover:text-fg")}>
                    <span className={cx("flex [&>svg]:h-4 [&>svg]:w-4", t.active && "text-pos")}>{t.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block">{t.label}</span>
                      {hint[t.key] && <span className="block truncate text-[11px] font-normal">{hint[t.key]}</span>}
                    </span>
                    {t.key === "watchlist" && nWatch > 0 && <span className="rounded bg-line px-1.5 text-[10px]">{nWatch}</span>}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <div className="mt-4 border-t border-line px-4 py-3 sm:hidden">
            <div className="px-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-dim">Look</div>
            <LookOptions />
            <div className="mt-3"><SignedIn /></div>
          </div>
          <div ref={gamesRef} className="border-t border-line sm:mt-4">
            <button onClick={() => setGamesOpen((o) => !o)} aria-expanded={gamesOpen} className="flex w-full items-center justify-between px-5 py-3 text-[10px] font-semibold uppercase tracking-wider text-dim hover:text-fg">
              Today&apos;s games <IChevronDown className={cx("h-3.5 w-3.5", gamesOpen && "rotate-180")} />
            </button>
            {gamesOpen && <GamesList />}
          </div>
        </div>
      </aside>
    </div>
  );
}

/** The site's one layout: page groups across the top on computers, with the group's pages under them; on smaller screens just the groups, whose dropdowns list the pages, plus a menu. */
export default function Shell({ children }: { children: React.ReactNode }) {
  const sections = useSections();
  const path = usePathname();
  usePinchFit();
  const [menu, setMenu] = useState(false);
  const cur = sections.find((s) => s.active);
  const ownSearch = OWN_SEARCH.includes(path);
  // small laptops: bring the current page's tab into view when the row is wider than the screen
  const tabsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = tabsRef.current, on = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && on) row.scrollLeft += on.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - on.offsetWidth) / 2;
  }, [path]);
  return (
    <div className="ml-[var(--view-x,0px)] flex min-h-screen w-[var(--view-w,auto)] lg:[--head:110px]">
      {menu && <MobileMenu sections={sections} onClose={() => setMenu(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-[var(--view-y,0px)] z-40 border-b border-line bg-bg/95 backdrop-blur">
          {/* small screens: the page groups get their own row; on phones search does too, under it */}
          <div className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2 sm:gap-x-3 sm:px-5 lg:gap-y-0 lg:pb-2 lg:pt-0">
            <FitRow className="w-full items-center gap-x-2 sm:contents">
            <button className="rounded-lg p-2 text-muted hover:bg-panel-2 max-sm:-ml-2 max-sm:shrink-0 lg:hidden" onClick={() => setMenu(true)} aria-label="Menu"><IMenu className="h-5 w-5" /></button>
            {/* computers: logo and page groups up here, the group's pages and search in the row below */}
            <Link href="/" className="hidden h-14 shrink-0 items-center lg:flex" aria-label="BuildMyBetslip home"><span className="xl:hidden"><Logo small mark /></span><span className="hidden xl:block"><Logo small /></span></Link>
            <nav className="hidden shrink-0 items-center gap-1 lg:ml-3 lg:flex" aria-label="Page groups">{sections.filter((s) => s.tabs.length > 0).map((s) => <GroupLink key={s.key} s={s} />)}</nav>
            <div className="flex shrink-0 lg:order-2 lg:ml-auto"><SportSwitch /></div>
            <UnitBox />
            <div className={cx("flex shrink-0 items-center gap-1.5 sm:order-2", ownSearch && "sm:ml-auto", "lg:ml-0")}>
              <OddsRefresh />
              <BankrollMenu />
              <SlipMenu />
              {/* tablets and computers: sizing and slip first, then the small tools as plain icons */}
              <span aria-hidden className="mx-1 hidden h-5 w-px bg-line sm:order-1 sm:block" />
              <WatchCount />
              <div className="max-sm:hidden sm:order-4"><AppearanceMenu /></div>
              <Link href="/settings" aria-label="Settings" title="Settings" aria-current={path === "/settings" ? "page" : undefined} className={cx("hidden h-8 w-8 items-center justify-center rounded-lg lg:order-5 lg:flex [&>svg]:h-4 [&>svg]:w-4", path === "/settings" ? "bg-panel-2 text-strong" : "text-muted hover:bg-panel-2 hover:text-fg")}><ISettings /></Link>
            </div>
            </FitRow>
            <div aria-hidden className="order-3 -mx-5 hidden h-px w-[calc(100%+2.5rem)] bg-line lg:block" />
            <GroupTabs sections={sections.filter((s) => s.tabs.length > 0)} />
            {cur && cur.tabs.length > 0 && (
              <nav ref={tabsRef} className="no-scrollbar order-4 -ml-2.5 -mr-1 hidden h-11 min-w-0 flex-[1_1_60%] gap-0.5 overflow-x-auto lg:flex" aria-label={`${cur.label} pages`}>
                {cur.tabs.map((t) => (
                  <Link key={t.key} href={t.href} aria-current={t.active ? "page" : undefined}
                    className={cx("flex h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2.5 text-[13px] transition-colors",
                      t.active ? "border-pos font-semibold text-strong" : "border-transparent font-medium text-muted hover:text-fg")}>
                    <span className="hidden xl:flex [&>svg]:h-4 [&>svg]:w-4">{t.icon}</span>{t.label}
                  </Link>
                ))}
              </nav>
            )}
            {!ownSearch && <SearchBox className="order-2 w-full max-w-none flex-none sm:order-1 sm:mx-auto sm:w-auto sm:max-w-[360px] sm:flex-1 lg:order-5 lg:mx-0 lg:ml-auto lg:w-60 lg:flex-none" />}
          </div>
        </header>
        <main className="min-w-0 flex-1 px-3 pb-6 pt-4 sm:px-5"><NewsTicker /><UploadStatusLine />{children}</main>
      </div>
    </div>
  );
}
