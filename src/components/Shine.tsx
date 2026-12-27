"use client";
import { useState } from "react";

/** A glint of gold across the slip each time a leg goes in. `n` is how many are in it. */
export default function Shine({ n }: { n: number }) {
  const [was, setWas] = useState(n);
  const [run, setRun] = useState(0); // a new key replays the animation
  if (n !== was) { setWas(n); if (n > was) setRun(run + 1); }
  return run > 0 ? <span key={run} aria-hidden className="gold-shine" /> : null;
}
