import { NextResponse } from "next/server";
import { underdogPosts } from "@/lib/data/underdog";

export const dynamic = "force-dynamic";

/**
 * GET: @UnderdogNBA's recent injury and lineup posts, or @UnderdogNFL's with ?sport=NFL. Costs money per new post, so only the
 * Lineups page and the NBA projections run ask, and visitors share each answer for a minute. ?fresh skips the shared copy (the projections run).
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, fresh = q.has("fresh");
  const posts = await underdogPosts(q.get("sport") === "NFL" ? "NFL" : "NBA", Date.now(), fresh);
  if (fresh) return NextResponse.json({ posts }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ posts }, { headers: { "Cache-Control": posts ? "public, s-maxage=60, stale-while-revalidate=60" : "public, s-maxage=300" } });
}
