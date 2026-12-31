"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { IX } from "../icons";
import type { PlayerSpot } from "./PlayerDetail";

const PlayerDetail = dynamic(() => import("./PlayerDetail"), { ssr: false, loading: () => <div className="p-8 text-muted">Loading…</div> });

/** The whole player screen (game log, odds, matchup) over the page you were on. Close, Escape, a click outside or the phone's back swipe returns to it. */
export default function PlayerPopup({ spot, onSpot, onClose }: { spot: PlayerSpot; onSpot: (s: PlayerSpot) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), close = useRef<HTMLButtonElement>(null), leave = useRef(onClose);
  useEffect(() => { leave.current = onClose; });
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null, root = document.documentElement, was = root.style.overflow;
    const behind = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.inert && !el.contains(box.current)); // nothing behind can be tabbed to
    behind.forEach((el) => { el.inert = true; });
    root.style.overflow = "hidden";
    close.current?.focus();
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape" && !box.current?.querySelector('[role="dialog"]')) leave.current(); }; // Escape closes a menu inside first
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); root.style.overflow = was; behind.forEach((el) => { el.inert = false; }); from?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-center bg-black/70 sm:p-5" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-label="Game log" onClick={(ev) => ev.stopPropagation()} className="flex h-full w-full max-w-[1800px] flex-col overflow-hidden bg-bg text-fg sm:rounded-2xl sm:border sm:border-line-2">
        <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2 sm:px-5">
          <span className="text-[15px] font-semibold text-strong">Game Log</span>
          <button ref={close} type="button" onClick={onClose} className="flex h-10 items-center gap-1.5 rounded-lg border border-line-2 bg-panel-2 pl-3 pr-4 text-[14px] font-semibold text-strong hover:bg-line"><IX className="h-4 w-4" /> Close</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-2 sm:px-5"><PlayerDetail popup={spot} onSpot={onSpot} /></div>
      </div>
    </div>, document.body);
}
