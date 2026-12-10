"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

const GENRES = ["Fantasy", "Romance", "Thriller", "Mystery", "Science Fiction", "Self-Help", "Business", "Memoir", "Children's", "Young Adult", "Health & Fitness", "Spirituality", "Other"];

export function NewBookForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { book } = await api<{ book: { id: string } }>("/api/books", Object.fromEntries(new FormData(e.currentTarget)));
      router.push(`/books/${book.id}`);
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card mt-6 space-y-4">
      <div>
        <label className="label" htmlFor="title">Working title</label>
        <input id="title" name="title" required maxLength={200} className="input" placeholder="e.g. The Last Lighthouse" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="genre">Genre</label>
          <input id="genre" name="genre" required list="genres" className="input" placeholder="Pick or type" />
          <datalist id="genres">
            {GENRES.map((g) => <option key={g} value={g} />)}
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="audience">Target audience</label>
          <input id="audience" name="audience" required className="input" placeholder="e.g. Adults who love cozy mysteries" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="idea">Your idea</label>
        <textarea
          id="idea"
          name="idea"
          required
          minLength={10}
          rows={6}
          className="input"
          placeholder="What is the book about? Main character / main message, setting, how it should feel, anything important…"
        />
      </div>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={loading}>
        {loading ? "Creating…" : "Create book"}
      </button>
    </form>
  );
}
