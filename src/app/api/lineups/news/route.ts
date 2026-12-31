import { NextResponse } from "next/server";
import { underdogPosts } from "@/lib/data/underdog";

export const dynamic = "force-dynamic";

/** GET: @UnderdogNBA's recent injury and lineup posts. Costs money per new post, so only the Lineups page asks, and visitors share each answer for a minute. */
export async function GET() {
  const posts = await underdogPosts();
  return NextResponse.json({ posts }, { headers: { "Cache-Control": posts ? "public, s-maxage=60, stale-while-revalidate=60" : "public, s-maxage=300" } });
}
