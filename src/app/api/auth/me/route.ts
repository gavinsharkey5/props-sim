import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, canRefresh, isOwner, readSession, seesDefaultEdges } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const email = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  return NextResponse.json({ email, defaultEdges: seesDefaultEdges(email), canRefresh: canRefresh(email), owner: isOwner(email) });
}
