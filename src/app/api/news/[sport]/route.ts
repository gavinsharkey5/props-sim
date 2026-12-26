import { NextResponse } from "next/server";
import { getNews } from "@/lib/data/news";
import type { Sport } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = (await params).sport.toUpperCase() as Sport;
  if (!["NFL", "NBA", "CFB"].includes(sport)) return NextResponse.json({ error: "Unknown sport" }, { status: 400 });
  try {
    const { items, injuries } = await getNews(sport);
    return NextResponse.json({ items, injuries }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch (e) {
    return NextResponse.json({ items: [], error: String(e) }, { status: 200 });
  }
}
