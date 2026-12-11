import type { Metadata } from "next";
import Link from "next/link";
import { pageUser } from "@/lib/auth";
import { STANDALONE_SERVICES } from "@/lib/config";

export const metadata: Metadata = { title: "Services" };

/** Standalone services hub: one service on a book the author wrote themselves. */
export default async function ServicesPage() {
  await pageUser();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Services for your own book</h1>
        <p className="muted">Already wrote your book? Pick just the service you need — the AI does not rewrite your text.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {STANDALONE_SERVICES.map((s) => (
          <Link key={s.id} href={"href" in s ? s.href : `/services/start?service=${s.id}`} className="card flex flex-col hover:border-gold">
            <span className="text-2xl">{s.icon}</span>
            <p className="mt-2 font-serif text-lg font-bold">{s.name}</p>
            <p className="mt-1 text-sm text-ink-soft">{s.text}</p>
            <p className="mt-auto pt-3 text-xs font-semibold text-ink">{s.price}</p>
          </Link>
        ))}
      </div>
      <p className="text-sm text-ink-soft">
        Want the AI to write the book with you? <Link href="/books/new" className="font-semibold text-ink underline">Start a new book</Link>.
      </p>
    </div>
  );
}
