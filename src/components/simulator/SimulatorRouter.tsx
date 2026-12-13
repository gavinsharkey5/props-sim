"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/store/app";
import SimulatorPage from "./SimulatorPage";
import NflSimulatorPage from "./NflSimulatorPage";
import { cx } from "../ui";

/** /simulator: NBA or NFL (football covers CFB too), picked by ?sport= or the sport you're on. */
export default function SimulatorRouter() {
  const q = useSearchParams();
  const router = useRouter();
  const current = useApp((s) => s.sport);
  const param = q.get("sport");
  const sport = param === "NBA" || param === "NFL" ? param : current === "NBA" ? "NBA" : "NFL";
  const sw = (
    <div className="flex rounded-lg border border-line bg-panel-2/60 p-0.5 text-[13px]" role="radiogroup" aria-label="Sport">
      {(["NBA", "NFL"] as const).map((s) => (
        <button key={s} role="radio" aria-checked={sport === s} onClick={() => sport !== s && router.push(`/simulator?sport=${s}`)}
          className={cx("h-7 rounded-md px-3 font-semibold", sport === s ? "bg-pos text-on-accent" : "text-muted hover:text-fg")}>{s}</button>
      ))}
    </div>
  );
  return sport === "NBA" ? <SimulatorPage key="nba" sportSwitch={sw} /> : <NflSimulatorPage key="nfl" sportSwitch={sw} />;
}
