"use client";
import { useMemo } from "react";
import { marketsFor } from "@/lib/markets";
import { useApp } from "@/store/app";
import type { EvalProp } from "@/lib/evaluate";
import { Pill } from "./ui";

export default function MarketTabs({ evals }: { evals: EvalProp[] }) {
  const { sport, market, set } = useApp();
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of evals) if (!e.prop.alt) c[e.market.key] = (c[e.market.key] ?? 0) + 1;
    return c;
  }, [evals]);
  const ms = marketsFor(sport).filter((m) => counts[m.key]);
  return (
    <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:-mx-5 sm:px-5">
      <Pill active={market === "all"} onClick={() => set({ market: "all" })}>All Props</Pill>
      {ms.map((m) => (
        <Pill key={m.key} active={market === m.key} onClick={() => set({ market: m.key })}>{m.label}</Pill>
      ))}
    </div>
  );
}
