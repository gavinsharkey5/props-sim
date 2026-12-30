import { NextResponse, type NextRequest } from "next/server";
import { archiveEnabled, readJson } from "@/lib/archive/server";
import { SESSION_COOKIE, canRefresh, readSession } from "@/lib/auth";
import { UPDATES_FILE, type SiteUpdate } from "@/lib/updates";

export const dynamic = "force-dynamic";

/** GET: reports from the scheduled site checks. They mention credits, so only people who can see those get them. */
export async function GET(req: NextRequest) {
  const allowed = archiveEnabled() && canRefresh(await readSession(req.cookies.get(SESSION_COOKIE)?.value));
  const updates = allowed ? ((await readJson<SiteUpdate[]>(UPDATES_FILE)) ?? []) : [];
  return NextResponse.json({ updates }, { headers: { "Cache-Control": "no-store" } });
}
