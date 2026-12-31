import { NextResponse } from "next/server";
import { underdogPosts } from "@/lib/data/underdog";

export const dynamic = "force-dynamic";

/** GET: @UnderdogNBA's recent injury and lineup posts, or @UnderdogNFL's with ?sport=NFL. Costs money per new post, so only the Lineups page asks, and visitors share each answer for a minute. */
export async function GET(req: Request) {
  const posts = await underdogPosts(new URL(req.url).searchParams.get("sport") === "NFL" ? "NFL" : "NBA");
  return NextResponse.json({ posts }, { headers: { "Cache-Control": posts ? "public, s-maxage=60, stale-while-revalidate=60" : "public, s-maxage=300" } });
}
