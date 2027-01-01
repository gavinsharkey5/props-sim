"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app";
import GamesList from "../GamesList";
import { cx } from "../ui";
import { IChevronDown, IMore, ISettings } from "../icons";
import { LookOptions, SignedIn, type Section } from "./nav";

const HEAD = "px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-dim";

/** Phones and tablets: the page groups in an oval floating above the bottom edge, in the look's green and lime. Tap one to pick any of its pages; More has today's games, Settings and the look. */
export default function PhoneBar({ sections }: { sections: Section[] }) {
  const sport = useApp((s) => s.sport);
  const active = useApp((s) => s.projectionSets.find((x) => x.id === s.activeSet[sport] && !x.sample));
  const nSlip = useApp((s) => Object.keys(s.slip).length);
  const nWatch = useApp((s) => s.watchlist.length);
  const [open, setOpen] = useState<string | null>(null);
  const [games, setGames] = useState(false);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  const close = () => setOpen(null);
  const group = sections.find((s) => s.key === open && s.tabs.length > 0);
  const settings = sections.find((s) => s.key === "settings");
  const hint: Record<string, React.ReactNode> = {
    plays: nSlip > 0 && `${nSlip} in slip`,
    projections: active?.name ?? "Last 10 Avg",
    watchlist: nWatch > 0 && `${nWatch} starred`,
  };
  const item = (key: string, label: string, icon: React.ReactNode, on: boolean) => (
    <button key={key} onClick={() => setOpen((o) => (o === key ? null : key))} aria-expanded={open === key} data-active={on || undefined}
      className={cx("flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full border text-[11px] font-semibold leading-none max-[359px]:text-[10px] [&>svg]:h-5 [&>svg]:w-5", on ? "page-tab text-strong" : "border-transparent text-muted")}>
      {icon}{label}
    </button>
  );
  return (
    <div className="lg:hidden">
      {open && <div className="fixed inset-0 z-[45] bg-black/60" onClick={close} />}
      {open && (
        <div role="dialog" aria-label={group ? `${group.label} pages` : "More"} className="page-sheet fixed inset-x-3 bottom-[calc(var(--bar-h)+8px)] z-[46] mx-auto max-h-[calc(100dvh-var(--bar-h)-72px)] max-w-[460px] overflow-y-auto rounded-[26px] border px-3 pb-3 pt-4 max-[359px]:px-1.5 shadow-2xl">
          <div>
            {group ? (
              <>
                <div className={HEAD}>{group.label}</div>
                <nav className="grid grid-cols-2 gap-1.5" aria-label={`${group.label} pages`}>
                  {group.tabs.map((t) => (
                    <Link key={t.key} href={t.href} onClick={close} aria-current={t.active ? "page" : undefined} data-active={t.active || undefined}
                      className={cx("flex h-12 min-w-0 items-center gap-2.5 rounded-lg border px-2.5 text-[14px] max-[359px]:gap-2 max-[359px]:text-[13px] [&>svg]:h-[18px] [&>svg]:w-[18px] [&>svg]:shrink-0", t.active ? "page-tab font-semibold text-strong" : "border-transparent font-medium text-fg hover:bg-panel-2")}>
                      {t.icon}
                      <span className="min-w-0"><span className="block truncate">{t.label}</span>{hint[t.key] && <span className={cx("block truncate text-[11px] font-normal", !t.active && "text-muted")}>{hint[t.key]}</span>}</span>
                    </Link>
                  ))}
                </nav>
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <div className={HEAD}>More</div>
                  <Link href="/settings" onClick={close} aria-current={settings?.active ? "page" : undefined} data-active={settings?.active || undefined}
                    className={cx("flex h-12 items-center gap-2.5 rounded-lg border px-2.5 text-[14px] [&>svg]:h-[18px] [&>svg]:w-[18px]", settings?.active ? "page-tab font-semibold text-strong" : "border-transparent font-medium text-fg hover:bg-panel-2")}><ISettings />Settings</Link>
                  <button onClick={() => setGames((g) => !g)} aria-expanded={games} className="flex h-12 w-full items-center justify-between rounded-lg px-2.5 text-[14px] font-medium text-fg hover:bg-panel-2">Today&apos;s Games<IChevronDown className={cx("h-4 w-4 text-muted transition-transform", games && "rotate-180")} /></button>
                  {games && <GamesList />}
                </div>
                <div><div className={HEAD}>Look</div><LookOptions /></div>
                <SignedIn />
              </div>
            )}
          </div>
        </div>
      )}
      <nav aria-label="Page groups" className={cx("page-bar fixed inset-x-3 bottom-[calc(10px+env(safe-area-inset-bottom,0px))] mx-auto h-[60px] max-w-[460px] rounded-full border p-[5px] backdrop-blur-xl", open ? "z-[46]" : "z-30")}>
        <div className="flex h-full gap-0.5">
          {sections.filter((s) => s.tabs.length > 0).map((s) => item(s.key, s.label, s.icon, open ? open === s.key : s.active))}
          {item("more", "More", <IMore />, open ? open === "more" : !!settings?.active)}
        </div>
      </nav>
    </div>
  );
}
