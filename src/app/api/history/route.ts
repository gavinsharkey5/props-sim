import { NextResponse } from "next/server";
import { getProvider } from "@/lib/data/provider";
import { parseSport } from "@/lib/data/route-util";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const sport = parseSport(u.searchParams.get("sport") ?? "");
  const prop = u.searchParams.get("prop");
  const book = u.searchParams.get("book");
  if (!sport || !prop || !book) return NextResponse.json({ error: "sport, prop, book required" }, { status: 400 });
  return NextResponse.json(await getProvider().getLineHistory(sport, prop, book));
}
