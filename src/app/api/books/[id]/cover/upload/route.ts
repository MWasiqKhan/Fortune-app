import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fileUrl } from "@/lib/book-files";
import { uploadCoverArt } from "@/lib/services/cover";

/** Upload your own picture as cover artwork (free). Form field: "file". */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover/upload">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new AppError("Choose an image to upload.");
  const saved = await uploadCoverArt(user.id, id, file);
  return NextResponse.json({ file: { id: saved.id, url: fileUrl(saved.id) } });
});
