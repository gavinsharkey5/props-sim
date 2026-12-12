import { NextResponse } from "next/server";
import { archiveEnabled, deleteArchived, getArchived } from "@/lib/archive/server";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Archive storage is not configured" }, { status: 503 });
  const s = await getArchived((await params).id);
  return s ? NextResponse.json(s) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!archiveEnabled()) return NextResponse.json({ error: "Archive storage is not configured" }, { status: 503 });
  await deleteArchived((await params).id);
  return NextResponse.json({ ok: true });
}
