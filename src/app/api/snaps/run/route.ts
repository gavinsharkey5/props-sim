import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { runRedZone } from "@/lib/data/redZoneStore";
import { runTargets } from "@/lib/data/targetStore";
import { runSnaps, type SeasonRun } from "@/lib/data/snapStore";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Saves NFL snap counts, targets and red zone plays when nflverse has new ones, and any past season not saved yet. Free data, no odds credits. Called daily. */
export async function GET() {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  // one failing doesn't stop the others. Red zone is last: its files are big, and a run cut short picks up where it stopped
  const snaps = await runSnaps().catch(failed), targets = await runTargets().catch(failed), redZone = await runRedZone().catch(failed);
  return NextResponse.json({ snaps, targets, redZone }, { status: [snaps, targets, redZone].some((r) => Object.keys(r.errors).length) ? 502 : 200 });
}

function failed(e: unknown): SeasonRun {
  console.error("snap counts, targets or red zone run failed", e);
  return { updated: "", loaded: {}, errors: { all: e instanceof Error ? e.message : "failed" } };
}
