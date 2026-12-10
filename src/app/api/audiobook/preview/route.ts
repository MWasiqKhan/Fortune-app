import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { previewVoice } from "@/lib/services/audiobook";

export const maxDuration = 60;

const schema = z.object({ voice: z.string() });

/** Short MP3 sample of a narrator voice. */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const { voice } = schema.parse(await readJson(req));
  const mp3 = await previewVoice(user.id, voice);
  return new Response(mp3 as unknown as BodyInit, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
});
