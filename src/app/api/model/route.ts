import { NextResponse } from "next/server";
import { archiveEnabled, readJson, writeJson } from "@/lib/archive/server";
import { isModel } from "@/lib/model/parse";
import type { ModelData } from "@/lib/model/types";

export const dynamic = "force-dynamic";
const FILE = "model/nfl.json";

/** GET: the NFL model built from the Mastersheet (null until one is uploaded). */
export async function GET() {
  if (!archiveEnabled()) return NextResponse.json({ enabled: false, model: null });
  return NextResponse.json({ enabled: true, model: await readJson<ModelData>(FILE) }, { headers: { "Cache-Control": "no-store" } });
}

/** POST: replace the model (the browser parses the workbook and sends the JSON). */
export async function POST(req: Request) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Storage is not set up" }, { status: 503 });
  const text = await req.text();
  if (text.length > 3_000_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return NextResponse.json({ error: "Bad JSON" }, { status: 400 }); }
  if (!isModel(body) || body.players.length > 2000 || Object.keys(body.teams).length > 40) return NextResponse.json({ error: "Not a model file" }, { status: 400 });
  await writeJson(FILE, body);
  return NextResponse.json({ ok: true, players: body.players.length, teams: Object.keys(body.teams).length });
}
