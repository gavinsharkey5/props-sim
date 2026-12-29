"use client";
import { useEffect, useRef, useState } from "react";
import { useNews } from "@/store/news";
import { useRoster, type Together } from "@/lib/teammates";
import type { Player, Sport } from "@/lib/types";
import InjuryTag from "../InjuryTag";
import { IChevronDown } from "../icons";
import { Headshot, cx } from "../ui";

export type Mates = Record<string, { name: string; how: Together }>;
const last = (n: string) => n.split(" ").slice(1).join(" ") || n;

/** Picks teammates to filter games by: with them, or without them. The list opens under the nearest `relative` parent. */
export default function TeammateFilter({ sport, player, today, value, onChange, className }: { sport: Sport; player: Player; /** his teammates on today's slate, most minutes first */ today: Player[]; value: Mates; onChange: (m: Mates) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const sample = !/^\w+-\d+$/.test(player.id);
  const roster = useRoster(sport, player.teamId, open && !sample);
  const injuries = useNews((s) => s.injuries[sport]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  // out today first (the reason most people open this), then today's players by minutes, then the rest
  const isOut = (p: Player) => /^(Out|Injured Reserve|Suspension|Doubtful)$/.test(injuries?.[p.id]?.status ?? "");
  const rank = new Map(today.map((p, i) => [p.id, i]));
  const all = [...today, ...(roster ?? []).filter((p) => !rank.has(p.id))].filter((p) => p.id !== player.id)
    .map((p, i) => [p, i] as const).sort(([a, i], [b, j]) => +isOut(b) - +isOut(a) || i - j).map(([p]) => p);
  const picked = Object.values(value);
  const label = !picked.length ? "Teammates" : picked.length === 1 ? `${picked[0].how === "with" ? "With" : "Without"} ${last(picked[0].name)}` : `${picked.length} Teammates`;
  const pick = (p: Player, how: Together) => {
    const next = { ...value };
    if (next[p.id]?.how === how) delete next[p.id];
    else next[p.id] = { name: p.name, how };
    onChange(next);
  };
  return (
    <span ref={box} className="flex">
      <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)} title={picked.map((m) => `${m.how === "with" ? "With" : "Without"} ${m.name}`).join(", ") || "With or without a teammate"}
        className={cx(className, "flex max-w-[190px] items-center gap-1.5", picked.length > 0 && "ring-1 ring-inset ring-line-2")}>
        <span className="truncate">{label}</span><IChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
      </button>
      {open && (
        <div role="dialog" aria-label="Teammates" className="absolute right-3 top-full z-30 mt-2 w-[340px] max-w-[calc(100%-1.5rem)] overflow-hidden rounded-xl border border-line-2 bg-panel shadow-xl">
          <div className="flex h-11 items-center justify-between border-b border-line px-4 text-[13px]">
            <span className="font-semibold text-strong">Teammates</span>
            {picked.length > 0 && <button type="button" onClick={() => onChange({})} className="font-medium text-muted hover:text-fg">Clear</button>}
          </div>
          <ul className="max-h-[320px] overflow-y-auto py-1">
            {all.map((p) => (
              <li key={p.id} className="flex h-11 items-center gap-2.5 px-4">
                <Headshot name={p.name} size={26} src={p.headshot} />
                <span className="min-w-0 truncate text-[13.5px] font-medium text-fg" title={p.name}>{p.name}</span>
                <InjuryTag player={p} className="shrink-0" />
                <span role="group" aria-label={p.name} className="ml-auto flex shrink-0 rounded-lg bg-bg p-0.5 text-[12px] font-semibold">
                  {(["with", "without"] as const).map((how) => (
                    <button key={how} type="button" aria-pressed={value[p.id]?.how === how} onClick={() => pick(p, how)}
                      className={cx("h-7 rounded-md px-2", value[p.id]?.how === how ? "bg-panel-2 text-strong ring-1 ring-inset ring-line-2" : "text-muted hover:text-fg")}>{how === "with" ? "With" : "Without"}</button>
                  ))}
                </span>
              </li>
            ))}
            {!sample && roster === undefined && <li className="px-4 py-2 text-[13px] text-dim">Loading…</li>}
            {!sample && roster === null && <li className="px-4 py-2 text-[13px] text-dim">The full roster couldn&apos;t be loaded. Close and reopen to try again.</li>}
          </ul>
        </div>
      )}
    </span>
  );
}
