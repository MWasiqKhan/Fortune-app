import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { textToDocx } from "@/lib/services/export";

const input = z.object({ text: z.string().trim().min(1).max(400_000), name: z.string().trim().max(120).optional() });

/** Download an edited text as a Word document (.docx). Free. */
export const POST = route(async (req: Request) => {
  await requireUser();
  const { text, name } = input.parse(await readJson(req));
  const base = (name ?? "edited").replace(/\.(docx|txt|md)$/i, "").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "edited";
  const data = await textToDocx(base, text);
  return new Response(Buffer.from(data), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "content-disposition": `attachment; filename="${base.endsWith("-feedback") ? base : `${base}-edited`}.docx"`,
      "cache-control": "no-store",
    },
  });
});
