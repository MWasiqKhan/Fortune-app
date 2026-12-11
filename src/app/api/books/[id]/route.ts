import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { z } from "zod";
import { bookInput, checkLength, getOwnedBook } from "@/lib/services/ghostwriting";
import { readSettings, settingsInput } from "@/lib/book-settings";
import { storyBibleSchema } from "@/lib/story-bible";
import { ILLUSTRATION_STYLES, type IllustrationStyleId } from "@/lib/config";

export const GET = route(async (_req: Request, ctx: RouteContext<"/api/books/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await getOwnedBook(user.id, id);
  const book = await db.book.findUnique({
    where: { id },
    include: {
      chapters: { orderBy: { number: "asc" } },
      marketingKits: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  return NextResponse.json({ book });
});

const patchInput = bookInput.partial().extend({
  subtitle: z.string().trim().max(200).optional(),
  authorName: z.string().trim().max(120).optional(),
  // Store link used in marketing texts. Empty = not set yet.
  bookLink: z.union([z.literal(""), z.url({ protocol: /^https?$/, message: "Enter a full link starting with https://" })]).optional(),
  settings: settingsInput.optional(),
  // The author edits the Story Bible on the book page (names, places, facts)
  storyBible: storyBibleSchema.optional(),
  // Art style used for every illustration of this book
  illustrationStyle: z.enum(ILLUSTRATION_STYLES.map((s) => s.id) as [IllustrationStyleId, ...IllustrationStyleId[]]).optional(),
});

export const PATCH = route(async (req: Request, ctx: RouteContext<"/api/books/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const existing = await getOwnedBook(user.id, id);
  const { settings, ...data } = patchInput.parse(await readJson(req));
  if (data.chapterLength || data.audience) checkLength(data.chapterLength ?? existing.chapterLength, data.audience ?? existing.audience);
  const book = await db.book.update({
    where: { id },
    // settings are merged, so each page can save only the fields it shows
    data: { ...data, ...(settings ? { settings: { ...readSettings(existing.settings), ...settings } } : {}) },
  });
  return NextResponse.json({ book });
});

export const DELETE = route(async (_req: Request, ctx: RouteContext<"/api/books/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await getOwnedBook(user.id, id);
  await db.book.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
