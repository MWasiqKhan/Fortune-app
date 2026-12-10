import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";

/**
 * Where generated files (covers, PDFs, EPUBs, MP3s) are kept.
 *  - Vercel Blob when BLOB_READ_WRITE_TOKEN is set (needed on Vercel — its disk is temporary)
 *  - otherwise a local folder (STORAGE_DIR, default ./storage) — fine on your own computer
 * Keys look like "local:<path>" or "blob:<url>".
 */
const localDir = () => path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.STORAGE_DIR || "storage");
const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

export async function saveFile(folder: string, ext: string, data: Uint8Array, contentType: string): Promise<string> {
  const name = `${folder}/${randomUUID()}.${ext}`;
  if (blobEnabled()) {
    const blob = await put(name, Buffer.from(data), { access: "public", contentType, addRandomSuffix: true });
    return `blob:${blob.url}`;
  }
  const full = path.join(localDir(), name);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return `local:${name}`;
}

/**
 * Direct URL for files kept in Vercel Blob (null for local files).
 * Big files (MP3s, ZIPs) must be downloaded from here — Vercel functions can't send more than 4.5 MB.
 */
export function directUrl(key: string, download = false): string | null {
  if (!key.startsWith("blob:")) return null;
  return key.slice(5) + (download ? "?download=1" : "");
}

export async function readStoredFile(key: string): Promise<Uint8Array> {
  if (key.startsWith("blob:")) {
    const res = await fetch(key.slice(5));
    if (!res.ok) throw new Error(`Stored file missing (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }
  const rel = key.replace(/^local:/, "");
  const full = path.join(localDir(), rel);
  if (!full.startsWith(localDir())) throw new Error("Bad storage key");
  return new Uint8Array(await readFile(full));
}

export async function deleteStoredFile(key: string) {
  try {
    if (key.startsWith("blob:")) await del(key.slice(5));
    else await unlink(path.join(localDir(), key.replace(/^local:/, "")));
  } catch {
    // already gone — fine
  }
}
