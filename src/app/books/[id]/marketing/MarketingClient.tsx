"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";
import { api } from "@/lib/client";

export function GenerateKitButton({ bookId, cost, again }: { bookId: string; cost: number; again: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <button
        className={again ? "btn-outline" : "btn-gold"}
        disabled={loading}
        onClick={async () => {
          setLoading(true);
          setError("");
          try {
            await api(`/api/books/${bookId}/marketing`);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setLoading(false);
          }
        }}
      >
        {loading ? "Creating your kit… (~30s)" : `${again ? "↻ Regenerate" : "✨ Generate kit"} · ${cost} credits`}
      </button>
      <ErrorNote message={error} compact />
    </div>
  );
}

export function CopyButton({ text, small }: { text: string; small?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className={`btn-outline ${small ? "px-2 py-1 text-xs" : "py-1.5"}`}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied ✓" : "Copy"}
    </button>
  );
}
