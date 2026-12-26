"use client";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/store/app";
import SimulatorPage from "./SimulatorPage";
import NflSimulatorPage from "./NflSimulatorPage";

/** /simulator: NBA or NFL (football covers CFB too), picked by ?sport= or the sport you're on. */
export default function SimulatorRouter() {
  const param = useSearchParams().get("sport");
  const current = useApp((s) => s.sport);
  const setSport = useApp((s) => s.setSport);
  const sport = param === "NBA" || param === "NFL" ? param : current === "NBA" ? "NBA" : "NFL";
  // a link can open the other sport: move the header's switch to match (only when the address changes)
  useEffect(() => {
    const now = useApp.getState().sport;
    if ((param === "NBA" && now !== "NBA") || (param === "NFL" && now === "NBA")) setSport(param);
  }, [param, setSport]);
  return sport === "NBA" ? <SimulatorPage key="nba" /> : <NflSimulatorPage key="nfl" />;
}
