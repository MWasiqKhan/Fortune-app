import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { directUrl, readStoredFile } from "@/lib/storage";

/** Serve a stored book file to its owner (or an admin). `?download=1` saves it instead of showing it. */
export const GET = route(async (req: Request, ctx: RouteContext<"/api/files/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const file = await db.bookFile.findUnique({ where: { id }, include: { book: { select: { title: true } } } });
  if (!file || (file.userId !== user.id && user.role !== "ADMIN")) throw new AppError("File not found.", 404, "NOT_FOUND");

  // Vercel Blob: send the browser straight to the file (no 4.5 MB function limit).
  const direct = directUrl(file.storageKey, new URL(req.url).searchParams.has("download"));
  if (direct) return Response.redirect(direct, 302);

  const data = await readStoredFile(file.storageKey);
  const ext = file.storageKey.split(".").pop() ?? "bin";
  const base = file.book.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 50) || "book";
  const meta = (file.meta ?? {}) as { filename?: string };
  const filename = meta.filename ?? `${base}-${file.kind.replace(/_/g, "-")}.${ext}`;
  const download = new URL(req.url).searchParams.has("download");

  const headers = {
    "content-type": file.mime,
    "content-disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
    "cache-control": "private, max-age=3600",
    "accept-ranges": "bytes",
  };

  // Range requests let audio players show the length and jump around in an MP3.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = data.byteLength;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    }
    const part = data.subarray(start, end + 1);
    return new Response(part as unknown as BodyInit, {
      status: 206,
      headers: { ...headers, "content-length": String(part.byteLength), "content-range": `bytes ${start}-${end}/${size}` },
    });
  }

  return new Response(data as unknown as BodyInit, { headers: { ...headers, "content-length": String(data.byteLength) } });
});
