import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { readManuscript } from "@/lib/manuscript-import";

/** Read an uploaded .docx / .txt / .md and return its text (e.g. for the Editing studio). Free. Form field: "file". */
export const POST = route(async (req: Request) => {
  await requireUser();
  const file = (await req.formData()).get("file");
  if (!(file instanceof File) || file.size === 0) throw new AppError("Choose a file to upload.");
  const text = (await readManuscript(file)).replace(/^#{1,3}\s+/gm, "");
  return NextResponse.json({ text, name: file.name });
});
