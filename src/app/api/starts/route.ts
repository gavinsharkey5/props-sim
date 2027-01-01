import { NextResponse } from "next/server";
import { qbStarts } from "@/lib/data/starts";

export const maxDuration = 60;

/** GET ?player=NFL-3918298: the dates of every game this quarterback started. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("player")?.match(/^NFL-(\d+)$/)?.[1];
  if (!id) return NextResponse.json({ error: "NFL player required" }, { status: 400 });
  try {
    return NextResponse.json(await qbStarts(id), { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=21600" } });
  } catch (e) {
    console.error("quarterback starts failed", e);
    return NextResponse.json({ error: "Games started didn't load" }, { status: 502 });
  }
}
