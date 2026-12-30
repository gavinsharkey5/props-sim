import { NextResponse, type NextRequest } from "next/server";
import { accountKey, chooseAccountSet, loadAccount, loadAccountSet, removeAccountSet, saveAccountSet } from "@/lib/account/server";
import type { AccountSets } from "@/lib/account/sync";
import { archiveEnabled } from "@/lib/archive/server";
import { SESSION_COOKIE, readSession } from "@/lib/auth";
import type { ProjectionSet } from "@/store/app";
import type { Sport } from "@/lib/types";

export const dynamic = "force-dynamic";
const SPORTS = ["NBA", "NFL", "CFB"];

const who = (req: NextRequest) => readSession(req.cookies.get(SESSION_COOKIE)?.value);
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const okId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{1,80}$/.test(id);
const okSport = (s: unknown): s is Sport => typeof s === "string" && SPORTS.includes(s);

/** Runs with the signed-in account; a storage problem is an error, never an empty list. */
async function answer(req: NextRequest, run: (email: string | null) => Promise<AccountSets>) {
  const email = await who(req);
  try {
    return NextResponse.json({ user: accountKey(email), ...(await run(email)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("account projections", e);
    return fail("Couldn't reach storage", 500);
  }
}

/** GET: this account's projection files and the one each sport uses. GET ?id=: one file with its rows. */
export async function GET(req: NextRequest) {
  if (!archiveEnabled()) return fail("Storage isn't configured", 503);
  const id = req.nextUrl.searchParams.get("id");
  if (id == null) return answer(req, loadAccount);
  if (!okId(id)) return fail("Bad id");
  const s = await loadAccountSet(await who(req), id);
  return s ? NextResponse.json(s, { headers: { "Cache-Control": "no-store" } }) : fail("Not found", 404);
}

/** POST { set, use }: save a file. POST { sport, id }: use another file, or none (id null). */
export async function POST(req: NextRequest) {
  if (!archiveEnabled()) return fail("Storage isn't configured", 503);
  const b = (await req.json().catch(() => null)) as { set?: Partial<ProjectionSet>; use?: boolean; sport?: string; id?: string | null } | null;
  if (!b || typeof b !== "object") return fail("Bad request");
  if (!b.set) {
    const { sport, id } = b;
    if (!okSport(sport) || !(id === null || okId(id))) return fail("Need sport and id");
    return answer(req, (email) => chooseAccountSet(email, sport, id));
  }
  const s = b.set;
  if (!okId(s.id) || !okSport(s.sport) || !Array.isArray(s.rows) || s.rows.length > 5000 || !(s.rows.length || s.blend?.length) || !s.createdAt || isNaN(Date.parse(s.createdAt))) return fail("Need id, sport, createdAt and rows");
  const set: ProjectionSet = {
    id: s.id, sport: s.sport, name: String(s.name ?? "Projections").slice(0, 200), createdAt: new Date(s.createdAt).toISOString(), rows: s.rows,
    fileName: s.fileName ? String(s.fileName).slice(0, 200) : undefined, archived: s.archived === true || undefined, blend: Array.isArray(s.blend) ? s.blend : undefined,
  };
  return answer(req, (email) => saveAccountSet(email, set, b.use === true));
}

/** DELETE { id }: take a file off this account. The archive keeps its copy. */
export async function DELETE(req: NextRequest) {
  if (!archiveEnabled()) return fail("Storage isn't configured", 503);
  const b = (await req.json().catch(() => null)) as { id?: string } | null;
  const id = b?.id;
  if (!okId(id)) return fail("Bad id");
  return answer(req, (email) => removeAccountSet(email, id));
}
