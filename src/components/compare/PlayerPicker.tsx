"use client";
import { useId, useMemo, useRef, useState, type RefObject } from "react";
import type { Player, Team } from "@/lib/types";
import { Headshot, TeamLogo, cx } from "../ui";
import { ISearch } from "../icons";
import PhoneSearch from "../PhoneSearch";
import { searchPlayers } from "@/lib/compare";

const SHOWN = 30;

/** Type a name to pick a player. Opens on the biggest names before you type. */
export default function PlayerPicker({ label, players, teams, autoFocus, onPick, onCancel }: {
  label: string; players: Player[]; teams: Record<string, Team>; autoFocus?: boolean; onPick: (id: string) => void; onCancel?: () => void;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const list = useMemo(() => searchPlayers(players, teams, q).slice(0, SHOWN), [q, players, teams]);

  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      const next = Math.min(list.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)));
      setAt(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && open && list[at]) onPick(list[at].id);
    else if (e.key === "Escape") { setOpen(false); onCancel?.(); }
  };

  return (
    <div className="relative w-full">
      <ISearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
      <input
        role="combobox" aria-label={label} aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open && list[at] ? `${id}-${at}` : undefined}
        autoFocus={autoFocus} autoComplete="off" value={q} placeholder={label}
        onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); onCancel?.(); }} onKeyDown={key}
        className="h-11 w-full rounded-lg border border-line bg-bg pl-9 pr-3 text-[14px] text-fg outline-none placeholder:text-dim focus:border-muted"
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-12 z-40 max-h-80 overflow-y-auto rounded-xl border border-line-2 bg-panel p-1 shadow-2xl">
          {list.map((p, i) => (
            <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)}
              onMouseDown={(e) => { e.preventDefault(); onPick(p.id); }}
              className={cx("flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[14px]", i === at && "bg-panel-2")}>
              <Headshot name={p.name} color={teams[p.teamId]?.color} size={30} src={p.headshot} />
              <span className="min-w-0 flex-1 truncate text-fg">{p.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-muted"><TeamLogo team={teams[p.teamId]} size={16} />{p.pos}</span>
            </li>
          ))}
          {!list.length && <li className="px-3 py-2 text-[13px] text-muted">No player with lines matches.</li>}
        </ul>
      )}
    </div>
  );
}

/** Phones: the same search, filling the screen. `inputRef` lets the tap that opens it raise the keyboard. */
export function PhonePlayerPicker({ label, players, teams, inputRef, onPick, onDone }: {
  label: string; players: Player[]; teams: Record<string, Team>; inputRef: RefObject<HTMLInputElement | null>; onPick: (id: string) => void; onDone: () => void;
}) {
  const [q, setQ] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const found = useMemo(() => searchPlayers(players, teams, q).slice(0, 2 * SHOWN), [q, players, teams]);
  return (
    <PhoneSearch label={label} placeholder={label} inputRef={inputRef} listRef={listRef} q={q} setQ={(text) => { setQ(text); listRef.current?.scrollTo(0, 0); }} onDone={onDone}>
      <ul aria-label={label}>
        {found.map((p) => (
          <li key={p.id} className="border-b border-line/60">
            <button type="button" onClick={() => onPick(p.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-panel-2">
              <Headshot name={p.name} color={teams[p.teamId]?.color} size={38} src={p.headshot} />
              <span className="min-w-0 flex-1 text-[16px] font-semibold text-strong">{p.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted"><TeamLogo team={teams[p.teamId]} size={18} />{teams[p.teamId]?.abbr} · {p.pos}</span>
            </button>
          </li>
        ))}
      </ul>
      {!found.length && <p className="px-4 py-6 text-center text-[14px] text-muted">No player with lines matches.</p>}
    </PhoneSearch>
  );
}
