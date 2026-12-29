import { NextResponse, type NextRequest } from "next/server";
import { archiveEnabled } from "@/lib/archive/server";
import { SESSION_COOKIE, readSession } from "@/lib/auth";
import { addLadder, loadLadders, removeLadder } from "@/lib/paper/server";
import type { LadderInput } from "@/lib/paper/ladders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const who = (req: NextRequest) => readSession(req.cookies.get(SESSION_COOKIE)?.value);
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const OFF = "Storage isn't configured, so nothing can be saved.";

/** GET: the ladder rungs this user added to Paper Trades. */
export async function GET(req: NextRequest) {
  if (!archiveEnabled()) return NextResponse.json({ enabled: false, bets: [] });
  return NextResponse.json({ enabled: true, bets: await loadLadders(await who(req)) }, { headers: { "Cache-Control": "no-store" } });
}

/** POST a LadderInput: add the picked rungs of one ladder. */
export async function POST(req: NextRequest) {
  if (!archiveEnabled()) return fail(OFF, 503);
  const body = (await req.json().catch(() => null)) as LadderInput | null;
  if (!body || typeof body !== "object") return fail("Bad request");
  const bets = await addLadder(await who(req), body);
  return typeof bets === "string" ? fail(bets) : NextResponse.json({ enabled: true, bets });
}

/** DELETE { id }: take a rung back before its game starts. */
export async function DELETE(req: NextRequest) {
  if (!archiveEnabled()) return fail(OFF, 503);
  const body = (await req.json().catch(() => null)) as { id?: string } | null;
  if (typeof body?.id !== "string") return fail("Bad request");
  const bets = await removeLadder(await who(req), body.id);
  return typeof bets === "string" ? fail(bets) : NextResponse.json({ enabled: true, bets });
}
