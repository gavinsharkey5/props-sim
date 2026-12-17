import { NextResponse } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { runPaper } from "@/lib/paper/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Log new 25%+ DD/TD plays and grade finished games. Called on a schedule and when the site is open. */
export async function GET() {
  if (!archiveEnabled()) return NextResponse.json({ error: "storage not configured" }, { status: 503 });
  return NextResponse.json(await runPaper());
}
