import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fileUrl } from "@/lib/book-files";
import { saveFinalCover } from "@/lib/services/cover";

/** Save the finished front cover (JPG made by the cover editor). Form field: "file". */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new AppError("No cover image received.");
  const saved = await saveFinalCover(user.id, id, file);
  return NextResponse.json({ file: { id: saved.id, url: fileUrl(saved.id) } });
});
