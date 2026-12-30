"use client";
import { useEffect, useState } from "react";

/** The current time, kept fresh so ages on screen keep counting. */
export function useNow(every = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
