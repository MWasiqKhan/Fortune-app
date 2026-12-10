"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";
import { api, downloadPost } from "@/lib/client";

export function OutlineButton({ bookId, hasChapters, cost, defaultCount }: { bookId: string; hasChapters: boolean; cost: number; defaultCount: number }) {
  const router = useRouter();
  const [count, setCount] = useState(defaultCount);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    if (hasChapters && !confirm("Generate a NEW outline? This replaces ALL current chapters (including written text).")) return;
    setLoading(true);
    setError("");
    try {
      await api(`/api/books/${bookId}/outline`, { chapterCount: count });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex items-center gap-2">
        <label className="text-sm text-ink-soft" htmlFor="count">Chapters</label>
        <input id="count" type="number" min={3} max={30} value={count} onChange={(e) => setCount(Number(e.target.value))} className="input w-20" />
        <button className={hasChapters ? "btn-outline" : "btn-gold"} onClick={run} disabled={loading}>
          {loading ? "Writing outline…" : `${hasChapters ? "New outline" : "Generate outline"} · ${cost} cr`}
        </button>
      </div>
      <ErrorNote message={error} compact />
    </div>
  );
}

export function ExportButtons({ bookId, disabled }: { bookId: string; disabled: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function run(format: "docx" | "md") {
    setLoading(format);
    setError("");
    try {
      await downloadPost(`/api/books/${bookId}/export`, { format });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-outline" disabled={disabled || !!loading} onClick={() => run("docx")}>
          {loading === "docx" ? "…" : "Word (.docx)"}
        </button>
        <button className="btn-outline" disabled={disabled || !!loading} onClick={() => run("md")}>
          {loading === "md" ? "…" : "Markdown (.md)"}
        </button>
      </div>
      {disabled && <p className="mt-2 text-xs text-ink-soft">Write at least one chapter first.</p>}
      <div className="mt-2"><ErrorNote message={error} compact /></div>
    </div>
  );
}

export function DeleteBookButton({ bookId }: { bookId: string }) {
  const router = useRouter();
  return (
    <button
      className="btn-danger w-full"
      onClick={async () => {
        if (!confirm("Delete this book and all its chapters? This cannot be undone.")) return;
        await api(`/api/books/${bookId}`, undefined, "DELETE");
        router.push("/books");
        router.refresh();
      }}
    >
      Delete book
    </button>
  );
}
