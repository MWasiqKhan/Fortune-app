import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { z } from "zod";
import { exportBook } from "@/lib/services/export";

const schema = z.object({ format: z.enum(["docx", "md"]).default("docx") });

/** POST (not GET) because it costs credits. Returns the file itself. */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/export">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { format } = schema.parse(await readJson(req));
  const file = await exportBook(user.id, id, format);
  return new Response(file.data as unknown as BodyInit, {
    headers: {
      "content-type": file.type,
      "content-disposition": `attachment; filename="${file.filename}"`,
      "cache-control": "no-store",
    },
  });
});
