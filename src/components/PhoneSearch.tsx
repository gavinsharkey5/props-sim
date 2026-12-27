"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ISearch, IX } from "./icons";

interface Props {
  label: string; placeholder: string;
  inputRef: RefObject<HTMLInputElement | null>; listRef: RefObject<HTMLDivElement | null>; q: string; setQ: (q: string) => void;
  onDone: () => void; picked?: number /* how many you have added, shown on Done */; startY?: number; children: ReactNode;
}

/** The keyboard is up when it covers a good part of the page. */
const keyboardUp = () => { const v = window.visualViewport; return !!v && window.innerHeight - v.height * v.scale > 120; };
const FADE = 120, KEYBOARD = 450; // ms: the fade out, and the longest wait for the keyboard to slide away

/**
 * Phones: search fills the screen above the keyboard. The box stays on top, scrolling the results puts the
 * keyboard away, and Done goes back to the page. When `open` turns false it keeps covering the page until the
 * keyboard is gone and the page behind is drawn, then fades out.
 */
export default function PhoneSearch({ open = true, ...props }: Props & { open?: boolean }) {
  const [shown, setShown] = useState(open);
  const [kept, setKept] = useState(props); // what was on screen when it closed
  if (open && !shown) setShown(true);
  if (open && kept.children !== props.children) setKept(props);
  if (!open && !shown) return null;
  return <Panel {...(open ? props : { ...props, q: kept.q, children: kept.children })} leaving={!open} onGone={() => setShown(false)} />;
}

function Panel({ label, placeholder, inputRef, listRef, q, setQ, onDone, picked = 0, startY = 0, children, leaving, onGone }: Props & { leaving: boolean; onGone: () => void }) {
  const cover = useRef<HTMLDivElement>(null);
  const gone = useRef(onGone);
  useEffect(() => { gone.current = onGone; });
  const box = useRef<HTMLDivElement>(null);
  const touchY = useRef(0);
  useLayoutEffect(() => {
    if (leaving) return; // let the page scroll again, and stop resizing while the keyboard slides away
    // the keyboard shrinks only the visual viewport, so size to that; and keep the page behind from scrolling
    const v = window.visualViewport, root = document.documentElement, was = root.style.overflow;
    const fit = () => { if (v && box.current) { box.current.style.top = `${v.offsetTop}px`; box.current.style.height = `${v.height}px`; } };
    root.style.overflow = "hidden";
    fit();
    v?.addEventListener("resize", fit); v?.addEventListener("scroll", fit);
    return () => { root.style.overflow = was; v?.removeEventListener("resize", fit); v?.removeEventListener("scroll", fit); };
  }, [leaving]);
  useEffect(() => {
    if (!leaving) return;
    const v = window.visualViewport, el = cover.current;
    let fade = 0, end = 0;
    const leave = () => {
      if (fade) return;
      fade = requestAnimationFrame(() => { fade = requestAnimationFrame(() => { if (el) el.style.opacity = "0"; end = window.setTimeout(() => gone.current(), FADE); }); });
    };
    const settle = () => { if (!keyboardUp()) leave(); };
    const up = keyboardUp();
    if (el?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (!up) leave();
    v?.addEventListener("resize", settle);
    const wait = window.setTimeout(leave, KEYBOARD);
    return () => { v?.removeEventListener("resize", settle); clearTimeout(wait); clearTimeout(end); cancelAnimationFrame(fade); if (el) el.style.opacity = ""; };
  }, [leaving]);
  useLayoutEffect(() => { listRef.current?.scrollTo(0, startY); }, [listRef, startY]);
  return createPortal(
    // the cover is taller than the screen, so the page never shows around the panel as the keyboard moves
    <div ref={cover} aria-hidden={leaving || undefined} className="fixed inset-x-0 -bottom-[50vh] -top-[50vh] z-[60] bg-bg" style={{ transition: `opacity ${FADE}ms ease-out` }}>
    <div ref={box} role="dialog" aria-modal="true" aria-label={label} onKeyDown={(ev) => { if (ev.key === "Escape") onDone(); }}
      className="fixed inset-x-0 top-0 flex h-dvh flex-col bg-bg text-fg">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <div className="relative min-w-0 flex-1">
          <ISearch className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          {/* 16px text: iPhones zoom the page in on anything smaller */}
          <input ref={inputRef} value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }}
            placeholder={placeholder} aria-label={placeholder} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
            className="h-11 w-full rounded-lg border border-line-2 bg-panel pl-10 pr-11 text-[16px] text-strong outline-none placeholder:text-dim focus:border-muted" />
          {q && <button type="button" onClick={() => { setQ(""); inputRef.current?.focus(); }} aria-label="Clear search" className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted"><IX className="h-[18px] w-[18px]" /></button>}
        </div>
        <button type="button" onClick={onDone} className="h-11 shrink-0 rounded-lg bg-strong px-4 text-[15px] font-bold text-bg">Done{picked > 0 && ` · ${picked}`}</button>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-panel"
        onTouchStart={(ev) => { touchY.current = ev.touches[0].clientY; }}
        onTouchMove={(ev) => { if (Math.abs(ev.touches[0].clientY - touchY.current) > 10) inputRef.current?.blur(); }}>
        {children}
      </div>
    </div>
    </div>, document.body);
}
