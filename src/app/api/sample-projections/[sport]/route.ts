import { getProvider } from "@/lib/data/provider";
import { cookies } from "next/headers";
import { SESSION_COOKIE, readSession, seesDefaultEdges } from "@/lib/auth";
import { parseSport } from "@/lib/data/route-util";

export async function GET(_req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  if (!seesDefaultEdges(await readSession((await cookies()).get(SESSION_COOKIE)?.value))) return new Response("not available", { status: 404 });
  const p = getProvider();
  if (!sport || !p.sampleProjectionsCsv) return new Response("not available", { status: 404 });
  const csv = await p.sampleProjectionsCsv(sport);
  return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="sample-projections-${sport.toLowerCase()}.csv"` } });
}
