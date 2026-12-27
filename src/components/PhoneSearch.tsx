"use client";
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ISearch, IX } from "./icons";

/**
 * Phones: search fills the screen above the keyboard. The box stays on top, scrolling the results puts the
 * keyboard away, and Done goes back to the page.
 */
export default function PhoneSearch({ label, placeholder, inputRef, listRef, q, setQ, onDone, footer, startY = 0, children }: {
  label: string; placeholder: string;
  inputRef: RefObject<HTMLInputElement | null>; listRef: RefObject<HTMLDivElement | null>; q: string; setQ: (q: string) => void;
  onDone: () => void; footer?: ReactNode; startY?: number; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const touchY = useRef(0);
  useLayoutEffect(() => {
    // the keyboard shrinks only the visual viewport, so size to that; and keep the page behind from scrolling
    const v = window.visualViewport, root = document.documentElement, was = root.style.overflow;
    const fit = () => { if (v && box.current) { box.current.style.top = `${v.offsetTop}px`; box.current.style.height = `${v.height}px`; } };
    root.style.overflow = "hidden";
    fit();
    v?.addEventListener("resize", fit); v?.addEventListener("scroll", fit);
    return () => { root.style.overflow = was; v?.removeEventListener("resize", fit); v?.removeEventListener("scroll", fit); };
  }, []);
  useLayoutEffect(() => { listRef.current?.scrollTo(0, startY); }, [listRef, startY]);
  return createPortal(
    <div ref={box} role="dialog" aria-modal="true" aria-label={label} onKeyDown={(ev) => { if (ev.key === "Escape") onDone(); }}
      className="fixed inset-x-0 top-0 z-[60] flex h-dvh flex-col bg-bg text-fg">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <div className="relative min-w-0 flex-1">
          <ISearch className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          {/* 16px text: iPhones zoom the page in on anything smaller */}
          <input ref={inputRef} value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }}
            placeholder={placeholder} aria-label={placeholder} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
            className="h-11 w-full rounded-lg border border-line-2 bg-panel pl-10 pr-11 text-[16px] text-strong outline-none placeholder:text-dim focus:border-muted" />
          {q && <button type="button" onClick={() => { setQ(""); inputRef.current?.focus(); }} aria-label="Clear search" className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted"><IX className="h-[18px] w-[18px]" /></button>}
        </div>
        <button type="button" onClick={onDone} className="h-11 shrink-0 rounded-lg bg-strong px-4 text-[15px] font-bold text-bg">Done</button>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-panel"
        onTouchStart={(ev) => { touchY.current = ev.touches[0].clientY; }}
        onTouchMove={(ev) => { if (Math.abs(ev.touches[0].clientY - touchY.current) > 10) inputRef.current?.blur(); }}>
        {children}
      </div>
      {footer}
    </div>, document.body);
}
