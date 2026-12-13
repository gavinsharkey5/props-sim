"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp, type Shell, type Theme } from "@/store/app";
import { SPORTS, type Sport } from "@/lib/types";
import { cx } from "../ui";
import { IBolt, IChart, IFlask, IGrid, IMarkets, IProps, ISettings, IStar } from "../icons";

export interface NavItem {
  key: string;
  label: string;
  short: string;
  icon: React.ReactNode;
  group: "bets" | "research" | "model";
  active: boolean;
  count?: number;
  go: () => void;
}

/** Every destination in the app, with active state. Props and Grid are the two views of "/". */
export function useNav(onNavigate?: () => void): NavItem[] {
  const path = usePathname();
  const router = useRouter();
  const { view, set, watchlist } = useApp();
  const floor = useApp((s) => s.edgePrefs.threshold);
  const nav = (href: string, v?: "card" | "grid") => () => {
    if (v) set({ view: v });
    router.push(href);
    onNavigate?.();
  };
  return [
    { key: "edges", label: `Edges ${floor}%+`, short: "Edges", icon: <IBolt />, group: "bets", active: path === "/edges", go: nav("/edges") },
    { key: "watchlist", label: "Watchlist", short: "Watch", icon: <IStar />, group: "bets", active: path === "/watchlist", count: watchlist.length, go: nav("/watchlist") },
    { key: "props", label: "Props", short: "Props", icon: <IProps />, group: "research", active: path === "/" && view === "card", go: nav("/", "card") },
    { key: "grid", label: "Grid", short: "Grid", icon: <IGrid />, group: "research", active: path === "/" && view === "grid", go: nav("/", "grid") },
    { key: "simulator", label: "Simulator", short: "Sim", icon: <IChart />, group: "research", active: path.startsWith("/simulator"), go: nav("/simulator") },
    { key: "markets", label: "Markets", short: "Markets", icon: <IMarkets />, group: "research", active: path === "/markets", go: nav("/markets") },
    { key: "projections", label: "Projections", short: "Proj", icon: <IFlask />, group: "model", active: path.startsWith("/projections"), go: nav("/projections") },
    { key: "settings", label: "Settings", short: "Settings", icon: <ISettings />, group: "model", active: path === "/settings", go: nav("/settings") },
  ];
}

export const NAV_GROUPS: { key: NavItem["group"]; label: string }[] = [
  { key: "bets", label: "Today's Bets" },
  { key: "research", label: "Research" },
  { key: "model", label: "Model" },
];

/** Title for the current page (shown in the Rail and Workflow layouts' header). */
export function usePageTitle(): { title: string; sub?: string } {
  const path = usePathname();
  const view = useApp((s) => s.view);
  const sport = useApp((s) => s.sport);
  const floor = useApp((s) => s.edgePrefs.threshold);
  if (path === "/") return view === "grid" ? { title: "Grid", sub: `${sport} odds screen` } : { title: "Props", sub: `${sport} player props` };
  if (path.startsWith("/edges")) return { title: `Edges ${floor}%+`, sub: "Best play per player" };
  if (path.startsWith("/player")) return { title: "Player", sub: sport };
  if (path.startsWith("/projections/archive")) return { title: "Projection archive", sub: "Every upload, by date" };
  if (path.startsWith("/projections")) return { title: "Projections", sub: "Upload and manage projection sets" };
  if (path.startsWith("/simulator")) return { title: "Simulator", sub: "Projection → fair odds at every line" };
  if (path.startsWith("/markets")) return { title: "Markets", sub: sport };
  if (path.startsWith("/watchlist")) return { title: "Watchlist", sub: sport };
  if (path.startsWith("/settings")) return { title: "Settings" };
  return { title: "PropSim" };
}

/** NBA / NFL / CFB segmented switch. */
export function SportSwitch({ vertical, onNavigate }: { vertical?: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const { sport, setSport } = useApp();
  return (
    <div className={cx("flex rounded-lg border border-line bg-panel-2/60 p-0.5", vertical && "flex-col")} role="radiogroup" aria-label="Sport">
      {SPORTS.map((s: Sport) => (
        <button
          key={s}
          onClick={() => { setSport(s); if (path.startsWith("/player")) router.push("/"); onNavigate?.(); }}
          className={cx("rounded-md px-2.5 py-1 text-xs font-bold", sport === s ? "bg-pos/15 text-pos" : "text-muted hover:text-fg")}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-pos text-sm font-black text-on-accent">P</span>
      {!compact && <span className="text-lg font-bold tracking-tight">Prop<span className="text-pos">Sim</span></span>}
    </span>
  );
}

const LOOKS: { key: Theme; label: string; sw: [string, string] }[] = [
  { key: "midnight", label: "Midnight", sw: ["#08090b", "#22c55e"] },
  { key: "slate", label: "Slate", sw: ["#0f1520", "#10b981"] },
  { key: "daylight", label: "Daylight", sw: ["#ffffff", "#16a34a"] },
];
export const SHELLS: { key: Shell; label: string; desc: string }[] = [
  { key: "rail", label: "Command Rail", desc: "Slim icon rail, page titles, maximum table space (default)" },
  { key: "classic", label: "Classic", desc: "Sidebar with leagues and today's games" },
  { key: "topnav", label: "Top Nav", desc: "No sidebar; everything in one header, full-width pages" },
  { key: "workflow", label: "Workflow", desc: "Sidebar grouped by task: bets, research, model" },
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

export function ShellOptions() {
  const shell = useApp((s) => s.settings.shell ?? "rail");
  const setSettings = useApp((s) => s.setSettings);
  return (
    <div className="space-y-1">
      {SHELLS.map((o) => (
        <button key={o.key} onClick={() => setSettings({ shell: o.key })} className={cx("flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left", shell === o.key ? "border-pos/60 bg-pos/10" : "border-transparent hover:bg-panel-2")}>
          <ShellGlyph k={o.key} on={shell === o.key} />
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold text-fg">{o.label}</span>
            <span className="block text-[11px] text-muted">{o.desc}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Tiny wireframe of each layout. */
function ShellGlyph({ k, on }: { k: Shell; on: boolean }) {
  const c = on ? "var(--color-pos)" : "var(--color-dim)";
  return (
    <svg width="34" height="24" viewBox="0 0 34 24" className="mt-0.5 shrink-0" aria-hidden>
      <rect x="0.5" y="0.5" width="33" height="23" rx="3" fill="none" style={{ stroke: c }} />
      {k === "classic" && <rect x="1" y="1" width="9" height="22" style={{ fill: c }} opacity={0.5} />}
      {k === "topnav" && <rect x="1" y="1" width="32" height="5" style={{ fill: c }} opacity={0.5} />}
      {k === "rail" && <><rect x="1" y="1" width="4" height="22" style={{ fill: c }} opacity={0.5} /><rect x="5" y="1" width="28" height="4" style={{ fill: c }} opacity={0.25} /></>}
      {k === "workflow" && <><rect x="1" y="1" width="10" height="22" style={{ fill: c }} opacity={0.25} />{[4, 10, 16].map((y) => <rect key={y} x="2.5" y={y} width="7" height="3" style={{ fill: c }} opacity={0.6} />)}</>}
    </svg>
  );
}

/** Palette button: pick the look and the layout. */
/** "Signed in as … · Sign out" (hidden when login isn't on) */
function SignedIn() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => { fetch("/api/auth/me").then((r) => r.json()).then((d: { email: string | null }) => setEmail(d.email)).catch(() => {}); }, []);
  if (!email) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line pt-3 text-[12px]">
      <span className="truncate text-muted">Signed in as <b className="text-fg">{email}</b></span>
      <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}
        className="shrink-0 rounded-md border border-line px-2 py-1 font-semibold text-fg hover:border-neg hover:text-neg">Sign out</button>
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
      <button onClick={() => setOpen((o) => !o)} className={cx("flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium", open ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")} title="Look & layout">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden><circle cx="12" cy="12" r="9" /><circle cx="8" cy="10" r="1.3" fill="currentColor" /><circle cx="12" cy="7.5" r="1.3" fill="currentColor" /><circle cx="16" cy="10" r="1.3" fill="currentColor" /><path d="M12 21a3 3 0 0 1 0-6h1.5a2 2 0 0 0 0-4" /></svg>
        <span className="hidden md:inline">Appearance</span>
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 space-y-3 rounded-xl border border-line bg-panel p-3 shadow-2xl">
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Look</div>
            <LookOptions />
          </div>
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Layout</div>
            <ShellOptions />
          </div>
          <SignedIn />
        </div>
      )}
    </div>
  );
}
