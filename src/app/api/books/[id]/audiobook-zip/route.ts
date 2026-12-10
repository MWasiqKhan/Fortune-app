import JSZip from "jszip";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { deleteStoredFile, directUrl, readStoredFile, saveFile } from "@/lib/storage";
import { getOwnedBook } from "@/lib/services/ghostwriting";

export const maxDuration = 120;

/** All narrated chapters as one .zip of MP3s (free). */
export const GET = route(async (_req: Request, ctx: RouteContext<"/api/books/[id]/audiobook-zip">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const book = await getOwnedBook(user.id, id);
  const files = await db.bookFile.findMany({ where: { bookId: id, kind: "audio_chapter" }, include: { chapter: { select: { number: true } } } });
  if (files.length === 0) throw new AppError("No chapters have been narrated yet.");
  files.sort((a, b) => (a.chapter?.number ?? 0) - (b.chapter?.number ?? 0));

  const zip = new JSZip();
  for (const f of files) {
    const name = (f.meta as { filename?: string } | null)?.filename ?? `${f.chapter?.number ?? f.id}.mp3`;
    zip.file(name, await readStoredFile(f.storageKey));
  }
  const data = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
  const base = book.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 50) || "audiobook";

  // On Vercel the zip is far above the 4.5 MB response limit — park it in Blob storage and redirect there.
  const key = await saveFile(`books/${id}/audiobook-zip`, "zip", data, "application/zip");
  const direct = directUrl(key, true);
  if (direct) return Response.redirect(direct, 302);
  await deleteStoredFile(key); // local: we answer directly below, no need to keep a copy
  return new Response(data as unknown as BodyInit, {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${base}-audiobook.zip"`, "cache-control": "no-store" },
  });
});
