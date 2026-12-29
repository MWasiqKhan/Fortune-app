import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fileUrl } from "@/lib/book-files";
import { uploadCoverArt } from "@/lib/services/cover";

/** Upload your own picture (free). Form fields: "file", optional "role" = art (default) | front | back | wrap (one picture: back + spine + front). */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover/upload">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const form = await req.formData();
  const file = form.get("file");
  const r = String(form.get("role") ?? "art");
  const role = r === "front" || r === "back" || r === "wrap" ? r : "art";
  if (!(file instanceof File)) throw new AppError("Choose an image to upload.");
  const saved = await uploadCoverArt(user.id, id, file, role);
  return NextResponse.json({ file: { id: saved.id, url: fileUrl(saved.id) } });
});
