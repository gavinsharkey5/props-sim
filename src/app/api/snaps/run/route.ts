import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { runSnaps } from "@/lib/data/snapStore";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Saves NFL snap counts when nflverse has new ones, and any past season not saved yet. Free data, no odds credits. Called daily. */
export async function GET() {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  try {
    const r = await runSnaps();
    return NextResponse.json(r, { status: Object.keys(r.errors).length ? 502 : 200 });
  } catch (e) {
    console.error("snap counts run failed", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 502 });
  }
}
