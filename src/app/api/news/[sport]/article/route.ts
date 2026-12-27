import { NextResponse } from "next/server";
import { articleSearchUrl, findArticle } from "@/lib/data/articles";
import { getNews } from "@/lib/data/news";
import type { Sport } from "@/lib/types";

export const dynamic = "force-dynamic";

const ESPN: Record<string, string> = { NFL: "nfl", NBA: "nba", CFB: "college-football" };

/** Opens the best news story for a player on the injury list: /api/news/NFL/article?player=<ESPN id> */
export async function GET(req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = (await params).sport.toUpperCase() as Sport;
  const id = new URL(req.url).searchParams.get("player") ?? "";
  if (!ESPN[sport] || !/^\d+$/.test(id)) return NextResponse.json({ error: "Unknown player" }, { status: 400 });
  const n = await getNews(sport).then((d) => d.items.find((x) => x.espnId === id), () => undefined);
  // dropped off the list since the page loaded: his ESPN page is all we know
  const url = !n ? `https://www.espn.com/${ESPN[sport]}/player/_/id/${id}`
    : (await findArticle(sport, n.name, n.teamName))?.url ?? articleSearchUrl(sport, n.name, n.teamName);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
