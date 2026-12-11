import type { Metadata } from "next";
import Link from "next/link";
import { pageUser } from "@/lib/auth";
import { STANDALONE_SERVICES } from "@/lib/config";
import { ServiceCard } from "@/components/ServiceCard";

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
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
        {STANDALONE_SERVICES.map((s) => (
          <ServiceCard key={s.id} tag={s.tag} name={s.name} text={s.text} price={s.price} href={"href" in s ? s.href : `/services/start?service=${s.id}`} />
        ))}
      </div>
      <p className="muted">
        Want the AI to write the book with you?{" "}
        <Link href="/books/new" className="link">
          Start a new book
        </Link>
        .
      </p>
    </div>
  );
}
