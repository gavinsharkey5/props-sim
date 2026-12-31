"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { SPORTS } from "@/lib/types";
import { shareOf, suggestedUnits } from "@/lib/units";
import { IWallet } from "../icons";
import { PhoneNumber } from "../plays/common";
import { cx } from "../ui";

const box = "flex h-10 cursor-text items-center rounded-lg border border-line-2 bg-bg px-3 text-[16px] font-semibold text-muted focus-within:border-muted";

/** Header button, on every page: your bankroll, and what 1 unit is for each sport. The same numbers as on Settings. */
export default function BankrollMenu() {
  const { bankroll, flatStakes } = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", away); };
  }, [open]);
  const units = suggestedUnits(bankroll);
  const same = SPORTS.every((s) => flatStakes?.[s] === units[s]);
  return (
    <div ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Bankroll $${bankroll.toLocaleString()}`} title="Bankroll and unit size"
        className={cx("flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-2 text-xs font-semibold sm:px-2.5", open ? "bg-panel-2 text-strong" : "text-muted hover:text-fg")}>
        <IWallet className="h-4 w-4" /><span className="hidden min-[1360px]:inline">Bankroll</span><span className="hidden tabular-nums text-fg sm:inline lg:max-[1179px]:hidden">${bankroll.toLocaleString()}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Bankroll" className="absolute right-3 top-14 z-50 w-[min(320px,calc(100vw-24px))] rounded-xl border border-line-2 bg-panel p-4 shadow-2xl sm:right-5">
          <label className="block text-[13px] font-semibold text-strong">Bankroll
            <span className={cx(box, "mt-1.5")}>$<PhoneNumber label="Bankroll, in dollars" value={bankroll} min={1} step={100} onChange={(v) => setSettings({ bankroll: v })} className="w-full min-w-0 pl-1" /></span>
          </label>
          <div className="mb-1.5 mt-4 text-[13px] font-semibold text-strong">1 Unit</div>
          <div className="grid grid-cols-3 gap-2">
            {SPORTS.map((s) => (
              <label key={s} className="block text-center text-[12px] font-medium text-muted">{s}
                <span className={cx(box, "mt-1 px-2")}>$<PhoneNumber label={`1 unit for ${s}, in dollars`} value={flatStakes?.[s] ?? 20} min={1} step={5} onChange={(v) => setSettings({ flatStakes: { ...flatStakes, [s]: v } })} className="w-full min-w-0 pl-1" /></span>
                <span className="mt-1 block tabular-nums">{shareOf(flatStakes?.[s] ?? 20, bankroll)}</span>
              </label>
            ))}
          </div>
          <button disabled={same} onClick={() => setSettings({ flatStakes: units })} className="mt-3 flex h-10 w-full items-center justify-center whitespace-nowrap rounded-lg bg-panel-2 text-[12.5px] font-semibold tabular-nums text-strong hover:bg-line disabled:text-muted disabled:hover:bg-panel-2">
            {same ? "Using Suggested Units" : `Use Suggested: ${SPORTS.map((s) => `$${units[s].toLocaleString()}`).join(" / ")}`}
          </button>
        </div>
      )}
    </div>
  );
}
