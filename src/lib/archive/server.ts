import { del, get, put } from "@vercel/blob";
import type { ArchiveEntry, ArchivedSet } from "./types";

/** Projection archive in the site's private Vercel Blob store (props-sim-archive). Server only. */
const INDEX = "projections/index.json";
const path = (id: string) => `projections/sets/${id.replace(/[^a-zA-Z0-9_-]/g, "")}.json`;

// ARCHIVE_DIR: local folder used instead of Blob (testing only)
const LOCAL = process.env.ARCHIVE_DIR;
export const archiveEnabled = () => !!process.env.BLOB_READ_WRITE_TOKEN || !!LOCAL;

export async function readJson<T>(p: string): Promise<T | null> {
  if (LOCAL) {
    const fs = await import("node:fs/promises");
    return fs.readFile(`${LOCAL}/${p.replace(/\//g, "__")}`, "utf8").then((t) => JSON.parse(t) as T).catch(() => null);
  }
  const r = await get(p, { access: "private", useCache: false }).catch(() => null);
  if (!r || r.statusCode !== 200) return null;
  return (await new Response(r.stream).json()) as T;
}
export async function writeJson(p: string, data: unknown) {
  if (LOCAL) {
    const fs = await import("node:fs/promises");
    await fs.mkdir(LOCAL, { recursive: true });
    await fs.writeFile(`${LOCAL}/${p.replace(/\//g, "__")}`, JSON.stringify(data));
    return;
  }
  await put(p, JSON.stringify(data), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 });
}

export async function listArchive(): Promise<ArchiveEntry[]> {
  const idx = (await readJson<ArchiveEntry[]>(INDEX)) ?? [];
  return idx.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export async function getArchived(id: string): Promise<ArchivedSet | null> {
  return readJson<ArchivedSet>(path(id));
}

export async function saveArchived(s: ArchivedSet): Promise<ArchiveEntry> {
  await writeJson(path(s.id), s);
  const entry: ArchiveEntry = {
    id: s.id, sport: s.sport, name: s.name, fileName: s.fileName, sourceFile: s.sourceFile, doubles: s.doubles, uploadedAt: s.uploadedAt, archivedAt: s.archivedAt,
    players: s.rows.length, matched: s.rows.filter((r) => r.playerId).length,
    stats: Array.from(new Set(s.rows.flatMap((r) => Object.keys(r.values ?? {})))),
  };
  const idx = (await readJson<ArchiveEntry[]>(INDEX)) ?? [];
  await writeJson(INDEX, [...idx.filter((e) => e.id !== s.id), entry]);
  return entry;
}

export async function deleteArchived(id: string) {
  const idx = (await readJson<ArchiveEntry[]>(INDEX)) ?? [];
  await writeJson(INDEX, idx.filter((e) => e.id !== id));
  if (LOCAL) { const fs = await import("node:fs/promises"); await fs.rm(`${LOCAL}/${path(id).replace(/\//g, "__")}`, { force: true }); return; }
  await del(path(id)).catch(() => undefined);
}
