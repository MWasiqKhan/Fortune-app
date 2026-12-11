"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

const GENRES = ["Fantasy", "Romance", "Thriller", "Mystery", "Science Fiction", "Self-Help", "Business", "Memoir", "Children's", "Young Adult", "Health & Fitness", "Spirituality", "Other"];

type Option = { id: string; label: string; only?: string[] };

export function NewBookForm({ audiences, lengths, defaultLength }: { audiences: Option[]; lengths: Option[]; defaultLength: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [audience, setAudience] = useState("");
  const [length, setLength] = useState(defaultLength);
  // The picture-book length is only offered for young children
  const allowed = lengths.filter((l) => !l.only || l.only.includes(audience));
  function pickAudience(a: string) {
    setAudience(a);
    const only = lengths.find((l) => l.id === length)?.only;
    if (only && !only.includes(a)) setLength(defaultLength);
  }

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
          <label className="label" htmlFor="audience">Who is it for?</label>
          <select id="audience" name="audience" required value={audience} onChange={(e) => pickAudience(e.target.value)} className="input">
            <option value="" disabled>Choose an age group…</option>
            {audiences.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="audienceNote">More about your readers (optional)</label>
        <input id="audienceNote" name="audienceNote" maxLength={500} className="input" placeholder="e.g. fans of cozy mysteries, reluctant readers, new parents…" />
      </div>
      <div>
        <label className="label" htmlFor="chapterLength">Length</label>
        <select id="chapterLength" name="chapterLength" value={length} onChange={(e) => setLength(e.target.value)} className="input">
          {allowed.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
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
      {error && <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={loading}>
        {loading ? "Creating…" : "Create book"}
      </button>
    </form>
  );
}
