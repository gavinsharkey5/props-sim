"use client";
import { useLayoutEffect, useState } from "react";

/**
 * Measure an element's width (for pixel-exact SVG charts). The element is kept in state, not a ref object,
 * so one that only appears later (a chart after a yes/no market) still gets measured.
 */
export function useWidth<T extends HTMLElement>(fallback = 600) {
  const [el, ref] = useState<T | null>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    if (!el) return;
    const set = (px: number) => setW(Math.max(200, Math.floor(px)));
    set(el.clientWidth); // before the first paint, so the fallback width never stretches a phone page
    const ro = new ResizeObserver(([e]) => set(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, w, el] as const;
}
