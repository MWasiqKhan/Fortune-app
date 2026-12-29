"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";

export function BuildFilesButton({ bookId, cost, disabled, again, label }: { bookId: string; cost: number; disabled: boolean; again: boolean; label?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <button
        className={again ? "btn-secondary" : "btn-primary"}
        disabled={disabled || loading}
        onClick={async () => {
          setLoading(true);
          setError("");
          try {
            await api(`/api/books/${bookId}/publish`);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setLoading(false);
          }
        }}
      >
        {loading ? "Building your files…" : `${label ?? (again ? "Rebuild files" : "Build publishing files")} · ${cost} credits`}
      </button>
      <ErrorNote message={error} compact />
    </div>
  );
}
