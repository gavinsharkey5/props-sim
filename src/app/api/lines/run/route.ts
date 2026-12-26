import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { saveNewLines } from "@/lib/data/nflLines";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Saves betting lines for newly finished NFL games (about 130 credits each, once per game). Called daily. */
export async function GET() {
  if (!archiveEnabled() || !process.env.ODDS_API_KEY) return NextResponse.json({ error: "storage or odds not configured" }, { status: 503 });
  return NextResponse.json(await saveNewLines());
}
