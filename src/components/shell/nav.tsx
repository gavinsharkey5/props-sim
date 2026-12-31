"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp, type Theme } from "@/store/app";
import { SPORTS, type Sport } from "@/lib/types";
import { cx } from "../ui";
import { IBolt, IBookmark, IChart, ICheck, IFlask, IGrid, IProps, ISettings, IList, ICard, ILadder, ICoins, ILink, IReceipt, ITarget, ISliders, IScale, ICompare, IUser, IMarkets, IFootball, IGoal } from "../icons";

export type SectionKey = "bet" | "research" | "model" | "results" | "settings";
export interface SectionTab { key: string; label: string; icon: React.ReactNode; href: string; active: boolean }
export interface Section { key: SectionKey; label: string; icon: React.ReactNode; href: string; active: boolean; tabs: SectionTab[] }

/** Every page on the site, by section. The sidebar, the page tabs and the phone menu all read this list. */
export function useSections(): Section[] {
  const path = usePathname();
  const sport = useApp((s) => s.sport);
  const tab = (key: string, label: string, icon: React.ReactNode, href: string, nested = false): SectionTab =>
    ({ key, label, icon, href, active: path === href || (nested && path.startsWith(`${href}/`)) });
  const section = (key: SectionKey, label: string, icon: React.ReactNode, tabs: SectionTab[], also = false): Section =>
    ({ key, label, icon, tabs, href: tabs[0].href, active: also || tabs.some((t) => t.active) });
  return [
    section("bet", "Bet", <IBolt />, [
      tab("plays", "Plays", <IList />, "/"),
      tab("player", "Player Cards", <ICard />, "/cards"),
      tab("ladders", "Ladders", <ILadder />, "/ladders"),
      ...(sport === "NBA" ? [] : [tab("td", "TD Allocation", <ICoins />, "/td")]),
      tab("parlays", "Parlays", <ILink />, "/parlays"),
      ...(sport === "NFL" ? [tab("compare", "Compare", <ICompare />, "/compare")] : []),
      tab("calculator", "Calculator", <IScale />, "/calculator"),
    ], path.startsWith("/player/")),
    section("research", "Research", <IGrid />, [
      tab("odds", "Odds Grid", <IGrid />, "/odds"),
      tab("props", "Props", <IProps />, "/props"),
      ...(sport === "NFL" ? [tab("snaps", "Snap Counts", <IMarkets />, "/snaps"), tab("targets", "Targets", <IFootball />, "/targets"), tab("redzone", "Red Zone", <IGoal />, "/redzone")] : []),
      ...(sport !== "CFB" ? [tab("lineups", "Lineups", <IUser />, "/lineups")] : []),
      tab("watchlist", "Watchlist", <IBookmark />, "/watchlist"),
    ]),
    section("model", "Model", <IFlask />, [
      tab("projections", "Projections", <IChart />, "/projections", true),
      tab("simulator", "Simulator", <IFlask />, "/simulator"),
      ...(sport === "NFL" ? [
        tab("model-teams", "NFL Teams", <ITarget />, "/model"),
        tab("model-callers", "Play-Callers", <ISliders />, "/model/callers"),
      ] : []),
    ]),
    section("results", "Results", <IReceipt />, [
      tab("paper", "Paper Trades", <IReceipt />, "/paper"),
      tab("audit", "Audit", <ICheck />, "/audit"),
    ]),
    { key: "settings", label: "Settings", icon: <ISettings />, href: "/settings", active: path === "/settings", tabs: [] },
  ];
}

/** NBA / NFL / CFB segmented switch. */
/** League logos (ESPN, the same source as the team logos). */
const SPORT_LOGO: Record<Sport, string> = {
  NFL: "https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png",
  NBA: "https://a.espncdn.com/i/teamlogos/leagues/500/nba.png",
  CFB: "https://a.espncdn.com/redesign/assets/img/icons/NCAASports_Football.png",
};

function SportLogo({ sport }: { sport: Sport }) {
  const [bad, setBad] = useState(false);
  if (bad) return <>{sport}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={SPORT_LOGO[sport]} alt="" width={22} height={22} className="h-[22px] w-[22px] shrink-0 object-contain" onError={() => setBad(true)} />;
}

/** The league logo in place of its name inside a heading. Falls back to the name if the image fails. */
export function SportTitleLogo({ sport }: { sport: Sport }) {
  const [bad, setBad] = useState<Sport | null>(null);
  if (bad === sport) return <>{sport}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={SPORT_LOGO[sport]} alt={sport} title={sport} className="inline-block h-[1.1em] w-[1.1em] object-contain align-[-0.2em]" onError={() => setBad(sport)} />;
}

/** The leagues as logos, in the top bar on every page. */
export function SportSwitch() {
  const path = usePathname();
  const router = useRouter();
  const { sport, setSport } = useApp();
  const pick = (s: Sport) => {
    setSport(s);
    // leave pages the new sport doesn't have
    if (path.startsWith("/player/") || (path === "/td" && s === "NBA") || ((path === "/compare" || path === "/snaps" || path === "/targets" || path === "/redzone") && s !== "NFL") || (path === "/lineups" && s === "CFB")) router.push("/");
    else if (path.startsWith("/model") && s !== "NFL") router.push("/projections");
    else if (path === "/simulator") router.push("/simulator"); // drop the old sport from the address
  };
  return (
    <div className="flex rounded-lg border border-line bg-panel-2/60 p-0.5" role="radiogroup" aria-label="Sport">
      {SPORTS.map((s: Sport) => (
        <button
          key={s}
          onClick={() => pick(s)}
          aria-checked={sport === s} role="radio" aria-label={s} title={s}
          className={cx("flex h-8 w-9 items-center max-[389px]:w-8 sm:w-11 justify-center rounded-md text-xs font-bold transition-colors", sport === s ? "bg-panel text-strong ring-1 ring-line-2" : "text-muted hover:bg-panel hover:text-fg")}
        >
          <SportLogo sport={s} />
        </button>
      ))}
    </div>
  );
}

export function Logo({ small, mark }: { small?: boolean; mark?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 64 64" className="h-8 w-8 shrink-0" aria-hidden="true">
        <path className="fill-strong" fillRule="evenodd" d="M31.7 3.5A29 29 0 1 0 60.4 30.7H53.8A22.4 22.4 0 0 0 31.7 10.1ZM45.1 17.6Q46.3 17.2 45.9 18.4L36.7 37.1Q36.4 37.7 35.8 38L15.3 49.4Q14.2 49.8 14.6 48.7L25 28.6Q25.3 28 25.9 27.7Z" />
        <path className="fill-accent" d="M34.5 2.6A30 30 0 0 1 61.1 27.6H55.9A24.9 24.9 0 0 0 34.5 7.8Z" />
        <circle className="fill-accent" cx="30.8" cy="33.1" r="2.8" />
      </svg>
      {!mark && <span className={cx("font-bold tracking-tight text-strong", small ? "text-base" : "text-lg")}>BetPropsRight</span>}
    </span>
  );
}

const LOOKS: { key: Theme; label: string; sw: [string, string] }[] = [
  { key: "midnight", label: "Midnight", sw: ["#08090b", "#22c55e"] },
  { key: "slate", label: "Slate", sw: ["#0f1520", "#10b981"] },
  { key: "daylight", label: "Daylight", sw: ["#ffffff", "#16a34a"] },
];

export function LookOptions() {
  const theme = useApp((s) => s.settings.theme ?? "midnight");
  const setSettings = useApp((s) => s.setSettings);
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {LOOKS.map((l) => (
        <button key={l.key} onClick={() => setSettings({ theme: l.key })} className={cx("flex flex-col items-center gap-1.5 rounded-lg border px-2 py-2 text-xs", theme === l.key ? "border-pos/60 bg-pos/10 text-fg" : "border-line text-muted hover:text-fg")}>
          <span className="h-6 w-10 rounded-md border border-line-2" style={{ background: `linear-gradient(135deg, ${l.sw[0]} 55%, ${l.sw[1]} 55%)` }} />
          {l.label}
        </button>
      ))}
    </div>
  );
}

/** "Signed in as … · Sign out" (hidden when login isn't on) */
/** Side-menu Sign out (shown only when the login is on and you're signed in). */
export function SignOutButton({ small }: { small?: boolean }) {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => { fetch("/api/auth/me").then((r) => r.json()).then((d: { email: string | null }) => setEmail(d.email)).catch(() => {}); }, []);
  if (!email) return null;
  return (
    <button title={`Signed in as ${email}. Click to sign out`} aria-label="Sign out"
      onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}
      className={cx("flex h-9 w-full items-center gap-3 rounded-lg text-[13.5px] font-medium text-muted hover:bg-neg/10 hover:text-neg", small ? "justify-center" : "px-3")}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5" /><path d="M5 12h11" /></svg>
      {!small && "Sign out"}
    </button>
  );
}

export function SignedIn() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => { fetch("/api/auth/me").then((r) => r.json()).then((d: { email: string | null }) => setEmail(d.email)).catch(() => {}); }, []);
  if (!email) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line pt-3 text-[12px]">
      <span className="truncate text-muted">Signed in as <b className="text-fg">{email}</b></span>
      <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}
        className="shrink-0 rounded-md border border-line px-2 py-1 font-semibold text-fg hover:border-neg hover:text-neg">Sign Out</button>
    </div>
  );
}

export function AppearanceMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className={cx("flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium", open ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")} title="Appearance" aria-label="Appearance">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden><circle cx="12" cy="12" r="9" /><circle cx="8" cy="10" r="1.3" fill="currentColor" /><circle cx="12" cy="7.5" r="1.3" fill="currentColor" /><circle cx="16" cy="10" r="1.3" fill="currentColor" /><path d="M12 21a3 3 0 0 1 0-6h1.5a2 2 0 0 0 0-4" /></svg>
        <span className="hidden 2xl:inline">Appearance</span>
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 space-y-3 rounded-xl border border-line bg-panel p-3 shadow-2xl">
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Look</div>
            <LookOptions />
          </div>
          <SignedIn />
        </div>
      )}
    </div>
  );
}
