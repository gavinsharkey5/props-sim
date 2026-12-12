"use client";
import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useApp, type Theme } from "@/store/app";
import { useSportData } from "@/store/data";
import { marketsFor } from "@/lib/markets";
import { Headshot, TeamLogo, cx } from "./ui";
import { IBookmark, IGrid, IList, IMenu, ISearch, IStar } from "./icons";

export default function TopBar({ onMenu, ready }: { onMenu: () => void; ready: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const { view, set, sport, watchlist, saved, setFilters } = useApp();
  const { slate } = useSportData(sport);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!slate || s.length < 2) return null;
    const players = Object.values(slate.players).filter((p) => p.name.toLowerCase().includes(s)).slice(0, 8);
    const teams = Object.values(slate.teams).filter((t) => t.name.toLowerCase().includes(s) || t.abbr.toLowerCase() === s).slice(0, 4);
    const markets = marketsFor(sport).filter((m) => m.label.toLowerCase().includes(s)).slice(0, 4);
    return { players, teams, markets };
  }, [q, slate, sport]);

  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur sm:gap-3 sm:px-5">
      <button className="rounded-lg p-2 text-muted hover:bg-panel-2 lg:hidden" onClick={onMenu} aria-label="Menu"><IMenu className="h-5 w-5" /></button>
      <div className="relative max-w-xl flex-1">
        <ISearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search players, teams, props…"
          className="h-9 w-full rounded-lg border border-line bg-panel pl-9 pr-3 text-sm outline-none placeholder:text-dim focus:border-line-2"
        />
        {ready && open && results && (
          <div className="absolute left-0 right-0 top-11 z-50 max-h-96 overflow-y-auto rounded-xl border border-line bg-panel p-1 shadow-2xl">
            {results.players.map((p) => (
              <button key={p.id} onMouseDown={() => go(`/player/${p.id}`)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2">
                <Headshot name={p.name} color={slate!.teams[p.teamId].color} size={28} />
                <span className="flex-1">{p.name}</span>
                <span className="text-xs text-muted">{slate!.teams[p.teamId].abbr} · {p.pos}</span>
              </button>
            ))}
            {results.teams.map((t) => (
              <button key={t.id} onMouseDown={() => { setFilters({ team: t.id }); set({ market: "all" }); go("/"); }} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2">
                <TeamLogo team={t} size={24} /> <span className="flex-1">{t.name}</span><span className="text-xs text-muted">Team</span>
              </button>
            ))}
            {results.markets.map((m) => (
              <button key={m.key} onMouseDown={() => { set({ market: m.key }); go("/"); }} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2">
                <span className="w-6 text-center text-[10px] font-bold text-pos">{m.short}</span><span className="flex-1">{m.label}</span><span className="text-xs text-muted">Market</span>
              </button>
            ))}
            {!results.players.length && !results.teams.length && !results.markets.length && <div className="px-3 py-2 text-sm text-muted">No results</div>}
          </div>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <div className="flex rounded-lg border border-line bg-panel p-0.5" role="tablist" aria-label="View">
          {(["card", "grid"] as const).map((v) => (
            <button
              key={v}
              onClick={() => { set({ view: v }); if (path !== "/") router.push("/"); }}
              className={cx("flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium sm:px-3", ready && view === v ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")}
            >
              {v === "card" ? <IList /> : <IGrid />}
              <span className="hidden sm:inline">{v === "card" ? "Cards" : "Grid"}</span>
            </button>
          ))}
        </div>
        <ThemePicker />
        <Link href="/watchlist" className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-panel-2 hover:text-fg" title="Watchlist">
          <IStar className="h-4 w-4 text-yellow-400" filled /> {ready ? watchlist.length : 0}
        </Link>
        <Link href="/watchlist#saved" className="hidden items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-panel-2 hover:text-fg sm:flex" title="Saved">
          <IBookmark className="h-4 w-4 text-sky-400" filled /> {ready ? saved.length : 0}
        </Link>
        <span className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-panel-2 text-xs font-semibold text-muted" title="Accounts coming soon">G</span>
      </div>
    </header>
  );
}

const LOOKS: { key: Theme; label: string; sw: [string, string] }[] = [
  { key: "midnight", label: "Midnight", sw: ["#08090b", "#22c55e"] },
  { key: "slate", label: "Slate", sw: ["#0f1520", "#10b981"] },
  { key: "daylight", label: "Daylight", sw: ["#ffffff", "#16a34a"] },
];

/** Switch between the three site looks. */
export function ThemePicker({ withLabels }: { withLabels?: boolean }) {
  const theme = useApp((s) => s.settings.theme ?? "midnight");
  const setSettings = useApp((s) => s.setSettings);
  return (
    <div className="flex rounded-lg border border-line bg-panel p-0.5" role="radiogroup" aria-label="Look">
      {LOOKS.map((l) => (
        <button
          key={l.key}
          onClick={() => setSettings({ theme: l.key })}
          title={`${l.label} look`}
          className={cx("flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium", theme === l.key ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")}
        >
          <span className="h-3.5 w-3.5 rounded-full border border-line-2" style={{ background: `linear-gradient(135deg, ${l.sw[0]} 50%, ${l.sw[1]} 50%)` }} />
          <span className={withLabels ? "" : "hidden xl:inline"}>{l.label}</span>
        </button>
      ))}
    </div>
  );
}
