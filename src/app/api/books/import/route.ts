import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { bookInput } from "@/lib/services/ghostwriting";
import { readManuscript, splitChapters } from "@/lib/manuscript-import";

/**
 * Standalone services (Stage 4): create a book from the author's own manuscript (free, no AI).
 * Form fields: title, authorName, genre, audience, idea (optional when a file is sent), file (.docx/.txt/.md, optional).
 * Without a file the book has no chapters — enough for "cover only" or "marketing only".
 */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const form = await req.formData();
  const field = (k: string) => String(form.get(k) ?? "").trim();
  const file = form.get("file");
  const hasFile = file instanceof File && file.size > 0;

  const text = hasFile ? await readManuscript(file) : "";
  if (!hasFile && field("idea").length < 10) throw new AppError("Upload your manuscript, or describe the book in a sentence or two.");
  const data = bookInput.parse({
    title: field("title"),
    genre: field("genre"),
    audience: field("audience"),
    audienceNote: field("audienceNote") || undefined,
    // The idea is used by the cover / marketing AI: the author's description, else the start of the manuscript
    idea: field("idea") || text.replace(/^#{1,3}\s+/gm, "").replace(/\s+/g, " ").slice(0, 1500),
  });
  const chapters = text ? splitChapters(text, data.title) : [];

  const book = await db.book.create({
    data: {
      ...data,
      userId: user.id,
      authorName: field("authorName").slice(0, 120),
      status: chapters.length ? "imported" : "draft",
      chapters: { create: chapters.map((c, i) => ({ number: i + 1, title: c.title, summary: "", content: c.content })) },
    },
  });
  return NextResponse.json({ book: { id: book.id }, chapters: chapters.length }, { status: 201 });
});
