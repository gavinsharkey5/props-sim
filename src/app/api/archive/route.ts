import { NextResponse } from "next/server";
import { archiveEnabled, listArchive, saveArchived } from "@/lib/archive/server";
import type { ArchivedSet } from "@/lib/archive/types";

export const dynamic = "force-dynamic";
const SPORTS = ["NBA", "NFL", "CFB"];

/** GET: every archived projection upload (newest first). */
export async function GET() {
  if (!archiveEnabled()) return NextResponse.json({ enabled: false, entries: [] });
  try {
    return NextResponse.json({ enabled: true, entries: await listArchive() });
  } catch (e) {
    return NextResponse.json({ enabled: true, entries: [], error: String(e) }, { status: 500 });
  }
}

/** POST: archive one projection set (same id overwrites, so retries are safe). */
export async function POST(req: Request) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Archive storage is not configured" }, { status: 503 });
  let b: Partial<ArchivedSet>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Body must be JSON" }, { status: 400 }); }
  if (!b.id || typeof b.id !== "string" || !b.sport || !SPORTS.includes(b.sport) || !Array.isArray(b.rows) || !b.rows.length || !b.uploadedAt) {
    return NextResponse.json({ error: "Need id, sport, uploadedAt and rows" }, { status: 400 });
  }
  if (b.rows.length > 5000) return NextResponse.json({ error: "Too many rows" }, { status: 400 });
  const s: ArchivedSet = {
    id: b.id.slice(0, 80), sport: b.sport, name: String(b.name ?? "Projections").slice(0, 200), fileName: b.fileName ? String(b.fileName).slice(0, 200) : undefined,
    sourceFile: b.sourceFile ? String(b.sourceFile).slice(0, 200) : undefined,
    doubles: b.doubles === "file" || b.doubles === "simulated" || b.doubles === "mixed" ? b.doubles : undefined,
    uploadedAt: new Date(b.uploadedAt).toISOString(), archivedAt: new Date().toISOString(), rows: b.rows,
  };
  try {
    return NextResponse.json({ entry: await saveArchived(s) });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
