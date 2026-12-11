"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";

type Option = { id: string; label: string };

/** Create the book for a standalone service (manuscript upload optional for cover / marketing), then open that service. */
export function StartServiceForm({ service, audiences, defaultAuthor }: { service: { id: string; file: boolean; next: string }; audiences: Option[]; defaultAuthor: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/books/import", { method: "POST", body: new FormData(e.currentTarget) });
      const data = (await res.json().catch(() => ({}))) as { book?: { id: string }; error?: string };
      if (!res.ok || !data.book) throw new Error(data.error || `Something went wrong (${res.status})`);
      router.push(`/books/${data.book.id}${service.next}`);
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card mt-6 space-y-4">
      <div>
        <label className="label" htmlFor="file">Your manuscript {service.file ? "" : "(optional)"}</label>
        <input
          id="file"
          name="file"
          type="file"
          accept=".docx,.txt,.md,.markdown"
          required={service.file}
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
          className="input file:mr-3 file:rounded-md file:border-0 file:bg-paper file:px-3 file:py-1"
        />
        <p className="mt-1 text-xs text-ink-soft">
          Word (.docx), text (.txt) or Markdown (.md), max 4 MB. Chapters are found from &quot;Chapter 1&quot;-style lines or headings. Your text is not changed.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="title">Book title</label>
        <input id="title" name="title" required maxLength={200} className="input" placeholder={fileName ? fileName.replace(/\.[^.]+$/, "") : "e.g. The Last Lighthouse"} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="authorName">Author name</label>
          <input id="authorName" name="authorName" defaultValue={defaultAuthor} maxLength={120} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="genre">Genre</label>
          <input id="genre" name="genre" required maxLength={100} className="input" placeholder="e.g. Mystery" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="audience">Who is it for?</label>
        <select id="audience" name="audience" required defaultValue="" className="input">
          <option value="" disabled>Choose an age group…</option>
          {audiences.map((a) => (
            <option key={a.id} value={a.id}>{a.label}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="idea">What is the book about? {service.file ? "(optional)" : ""}</label>
        <textarea
          id="idea"
          name="idea"
          rows={4}
          maxLength={5000}
          required={!service.file && !fileName}
          className="input"
          placeholder="A few sentences: main character or message, setting, mood. Used for the cover and marketing texts."
        />
      </div>
      <ErrorNote message={error} />
      <button className="btn-primary w-full sm:w-auto" disabled={loading}>
        {loading ? "Uploading…" : "Continue"}
      </button>
    </form>
  );
}
