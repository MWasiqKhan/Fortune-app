import { pageUser } from "@/lib/auth";
import { AUDIENCES, CHAPTER_LENGTHS, DEFAULT_CHAPTER_LENGTH } from "@/lib/config";
import { NewBookForm } from "./NewBookForm";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "New book" };

export default async function NewBookPage() {
  await pageUser();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="h1">Start a new book</h1>
      <p className="mt-1 muted">Tell us about your book. Creating it is free — the outline is the first AI step.</p>
      <NewBookForm
        audiences={AUDIENCES.map((a) => ({ id: a.id, label: a.label }))}
        lengths={Object.entries(CHAPTER_LENGTHS).map(([id, l]) => ({ id, label: l.label }))}
        defaultLength={DEFAULT_CHAPTER_LENGTH}
      />
    </div>
  );
}
