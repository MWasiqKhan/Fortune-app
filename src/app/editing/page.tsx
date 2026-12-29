import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { CREDIT_COSTS, EDITING_MAX_TOTAL_WORDS, EDITING_MAX_WORDS, EDITING_PART_WORDS } from "@/lib/config";
import { EDIT_MODES } from "@/lib/services/prompts";
import { countWords } from "@/lib/services/editing";
import { EditingStudio } from "./EditingStudio";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Editing studio" };

export default async function EditingPage({ searchParams }: PageProps<"/editing">) {
  const user = await pageUser();
  const { chapter } = await searchParams;
  const chapters = await db.chapter.findMany({
    where: { book: { userId: user.id }, NOT: { content: "" } },
    orderBy: [{ book: { updatedAt: "desc" } }, { number: "asc" }],
    select: { id: true, number: true, title: true, content: true, book: { select: { title: true } } },
    take: 300,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Editing studio</h1>
        <p className="muted">
          {CREDIT_COSTS["editing.per1000Words"]} credits per 1,000 words. Upload a whole manuscript (up to {EDITING_MAX_TOTAL_WORDS.toLocaleString()} words) — long documents are edited part by part and joined back into one Word file.
        </p>
      </div>
      <EditingStudio
        modes={Object.entries(EDIT_MODES).map(([id, m]) => ({ id, label: m.label, description: m.description }))}
        chapters={chapters.map((c) => ({ id: c.id, label: `${c.book.title} — Ch. ${c.number}: ${c.title}`, words: countWords(c.content) }))}
        initialChapterId={typeof chapter === "string" ? chapter : undefined}
        pricePer1000={CREDIT_COSTS["editing.per1000Words"]}
        maxWords={EDITING_MAX_WORDS}
        maxTotalWords={EDITING_MAX_TOTAL_WORDS}
        partWords={EDITING_PART_WORDS}
      />
    </div>
  );
}
