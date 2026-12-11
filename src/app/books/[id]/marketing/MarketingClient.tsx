"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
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
        className={again ? "btn-secondary" : "btn-primary"}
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
        {loading ? "Creating your kit… (~30s)" : `${again ? "Regenerate" : "Generate kit"} · ${cost} credits`}
      </button>
      <ErrorNote message={error} compact />
    </div>
  );
}

/** Save the store link once — every text in the kit then uses it. */
export function BookLinkForm({ bookId, initial }: { bookId: string; initial: string }) {
  const router = useRouter();
  const [link, setLink] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input
        value={link}
        onChange={(e) => {
          setLink(e.target.value);
          setMsg("");
        }}
        className="input flex-1"
        placeholder="https://www.amazon.com/dp/…"
        type="url"
      />
      <button
        className="btn-primary"
        disabled={saving || link.trim() === initial}
        onClick={async () => {
          setSaving(true);
          setMsg("");
          try {
            await api(`/api/books/${bookId}`, { bookLink: link.trim() }, "PATCH");
            setMsg("Saved");
            router.refresh();
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? "Saving…" : "Save link"}
      </button>
      {msg && <span className="text-xs text-ink-soft">{msg}</span>}
    </div>
  );
}

export function UseSubtitleButton({ bookId, subtitle, current }: { bookId: string; subtitle: string; current: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  if (current) return <span className="text-xs whitespace-nowrap text-success">Current subtitle</span>;
  return (
    <button
      className="btn-outline px-2 py-1 text-xs whitespace-nowrap"
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        await api(`/api/books/${bookId}`, { subtitle }, "PATCH").catch(() => {});
        setLoading(false);
        router.refresh();
      }}
    >
      Use as subtitle
    </button>
  );
}

export function CopyButton({ text, small }: { text: string; small?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="btn-secondary btn-sm"
      aria-label={copied ? "Copied" : "Copy"}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check size={15} strokeWidth={2} aria-hidden /> : <Copy size={15} strokeWidth={1.8} aria-hidden />}
      {small ? null : copied ? "Copied" : "Copy"}
      {small && <span className="sr-only">{copied ? "Copied" : "Copy"}</span>}
    </button>
  );
}
