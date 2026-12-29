import { BlobNotFoundError, BlobPreconditionFailedError, del, get, head, list, put } from "@vercel/blob";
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
/** Resolves to the file's new version (see versionOf). */
export async function writeJson(p: string, data: unknown): Promise<string | null> {
  if (LOCAL) {
    const fs = await import("node:fs/promises");
    await fs.mkdir(LOCAL, { recursive: true });
    await fs.writeFile(`${LOCAL}/${p.replace(/\//g, "__")}`, JSON.stringify(data));
    return versionOf(p);
  }
  return (await put(p, JSON.stringify(data), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 })).etag;
}
/** Changes whenever the file does, so a big file is only downloaded again when it's new. Null: no file. */
export async function versionOf(p: string): Promise<string | null> {
  if (LOCAL) {
    const fs = await import("node:fs/promises");
    return fs.stat(`${LOCAL}/${p.replace(/\//g, "__")}`).then((s) => String(s.mtimeMs), () => null);
  }
  return head(p).then((h) => h.etag, (e) => { if (e instanceof BlobNotFoundError) return null; throw e; });
}

/**
 * Change a file without losing a change someone else saves at the same moment: if it moved after we read it, read it again and
 * redo the change. Unlike readJson, a failed read throws, so a hiccup never replaces the file with an empty one.
 * `change` returns null to leave the file alone. Resolves to what the file now holds.
 */
export async function updateJson<T>(p: string, empty: T, change: (cur: T) => T | null): Promise<T> {
  if (LOCAL) {
    const cur = (await readJson<T>(p)) ?? empty, next = change(cur);
    if (next != null) await writeJson(p, next);
    return next ?? cur;
  }
  for (let tries = 0; ; tries++) {
    // the tag is read before the contents: if the file changes in between, the tag is old and the write is refused
    const etag = await head(p).then((h) => h.etag, (e) => { if (e instanceof BlobNotFoundError) return null; throw e; });
    let cur = empty;
    if (etag) {
      const r = await get(p, { access: "private", useCache: false });
      if (!r || r.statusCode !== 200) throw new Error(`could not read ${p}`);
      cur = (await new Response(r.stream).json()) as T;
    }
    const next = change(cur);
    if (next == null) return cur;
    try {
      await put(p, JSON.stringify(next), { access: "private", contentType: "application/json", addRandomSuffix: false, cacheControlMaxAge: 60, ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }) });
      return next;
    } catch (e) {
      if (tries >= 3 || (etag && !(e instanceof BlobPreconditionFailedError))) throw e;
    }
  }
}

/** File paths under a folder. */
export async function listPaths(prefix: string): Promise<string[]> {
  if (LOCAL) {
    const fs = await import("node:fs/promises");
    const files = await fs.readdir(LOCAL).catch(() => [] as string[]);
    return files.map((f) => f.replace(/__/g, "/")).filter((f) => f.startsWith(prefix));
  }
  const out: string[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix, limit: 1000, cursor });
    out.push(...r.blobs.map((b) => b.pathname));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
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
