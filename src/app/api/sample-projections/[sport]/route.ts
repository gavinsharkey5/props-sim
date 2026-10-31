import { getProvider } from "@/lib/data/provider";
import { parseSport } from "@/lib/data/route-util";

export async function GET(_req: Request, { params }: { params: Promise<{ sport: string }> }) {
  const sport = parseSport((await params).sport);
  const p = getProvider();
  if (!sport || !p.sampleProjectionsCsv) return new Response("not available", { status: 404 });
  const csv = await p.sampleProjectionsCsv(sport);
  return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="sample-projections-${sport.toLowerCase()}.csv"` } });
}
