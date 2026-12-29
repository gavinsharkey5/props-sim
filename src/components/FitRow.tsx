"use client";
import { useLayoutEffect, useRef } from "react";
import { cx } from "./ui";

const PHONE = "(max-width: 639.9px)";
const MIN = 0.55; // smaller than this can't be read

/** How far the row's contents run past its right edge, as the scale that would make them fit. Popups don't count. */
function scaleToFit(row: HTMLElement) {
  const box = row.getBoundingClientRect();
  let right = box.left;
  const walk = (el: Element) => {
    for (const kid of el.children) {
      const st = getComputedStyle(kid);
      if (st.display === "none" || st.position === "absolute" || st.position === "fixed") continue;
      if (st.display === "contents") walk(kid);
      else right = Math.max(right, kid.getBoundingClientRect().right);
    }
  };
  walk(row);
  return right - box.right > 0.5 ? box.width / (right - box.left) : 1;
}

/**
 * A row that never breaks onto a second line on phones: when it runs out of room, everything in it shrinks together until it fits.
 * Keep horizontal padding off the row itself. From 640px up it does nothing; pass `sm:contents` to make it disappear there.
 */
export default function FitRow({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const phone = window.matchMedia(PHONE);
    const watch = { childList: true, characterData: true, attributes: true, attributeFilter: ["class", "style"], subtree: true };
    const fit = () => {
      row.style.zoom = "";
      if (phone.matches) {
        let zoom = 1;
        // text doesn't shrink in exact proportion, so look again after each step
        for (let i = 0; i < 4 && zoom > MIN; i++) {
          const k = scaleToFit(row);
          if (k === 1) break;
          zoom = Math.max(MIN, Math.floor(zoom * k * 200) / 200);
          row.style.zoom = String(zoom);
        }
      }
      changes.takeRecords(); // our own edits
    };
    const changes = new MutationObserver(fit);
    changes.observe(row, watch);
    let width = 0;
    const size = new ResizeObserver(([e]) => { if (e.contentRect.width !== width) { width = e.contentRect.width; fit(); } });
    if (row.parentElement) size.observe(row.parentElement);
    phone.addEventListener("change", fit);
    fit();
    let on = true;
    document.fonts?.ready.then(() => { if (on) fit(); });
    return () => { on = false; changes.disconnect(); size.disconnect(); phone.removeEventListener("change", fit); };
  }, []);
  return <div ref={ref} className={cx("flex max-sm:flex-nowrap", className)}>{children}</div>;
}
