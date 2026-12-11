import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { bookInput, checkLength } from "@/lib/services/ghostwriting";

export const GET = route(async () => {
  const user = await requireUser();
  const books = await db.book.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { chapters: true } } },
  });
  return NextResponse.json({ books });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const data = bookInput.parse(await readJson(req));
  checkLength(data.chapterLength, data.audience);
  const book = await db.book.create({ data: { ...data, userId: user.id } });
  return NextResponse.json({ book }, { status: 201 });
});
