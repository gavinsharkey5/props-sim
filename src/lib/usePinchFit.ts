"use client";
import { useEffect } from "react";

const MAX = 1.3; // past this the zoom is on purpose: leave the page big and let it pan

/**
 * A trackpad pinch magnifies the page without telling the layout, so a slight one (easy to do by accident)
 * pushes the right-hand panel off the screen. While the pinch is small, this shares the visible area as
 * --view-w / --view-h / --view-x / --view-y so the shell fits inside it. Computers only.
 */
export function usePinchFit() {
  useEffect(() => {
    const v = window.visualViewport;
    if (!v || !window.matchMedia("(pointer: fine)").matches) return;
    const css = document.documentElement.style;
    let timer: ReturnType<typeof setTimeout> | undefined, on = false;
    const clear = () => { for (const k of ["w", "h", "x", "y"]) css.removeProperty(`--view-${k}`); };
    const move = () => { if (on) { css.setProperty("--view-x", `${v.offsetLeft}px`); css.setProperty("--view-y", `${v.offsetTop}px`); } };
    const fit = () => {
      on = v.scale > 1.001 && v.scale <= MAX;
      if (!on) return clear();
      css.setProperty("--view-w", `${v.width}px`);
      css.setProperty("--view-h", `${v.height}px`);
      move();
    };
    const resized = () => { clearTimeout(timer); timer = setTimeout(fit, 120); }; // once the pinch settles
    fit();
    v.addEventListener("resize", resized);
    v.addEventListener("scroll", move);
    return () => { clearTimeout(timer); v.removeEventListener("resize", resized); v.removeEventListener("scroll", move); clear(); };
  }, []);
}
