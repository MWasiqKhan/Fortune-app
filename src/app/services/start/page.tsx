import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { pageUser } from "@/lib/auth";
import { AUDIENCES, STANDALONE_SERVICES } from "@/lib/config";
import { StartServiceForm } from "./StartServiceForm";

export const metadata: Metadata = { title: "Start a service" };

export default async function StartServicePage({ searchParams }: PageProps<"/services/start">) {
  const user = await pageUser();
  const { service } = await searchParams;
  const s = STANDALONE_SERVICES.find((x) => x.id === service);
  if (!s || "href" in s) redirect("/services");

  return (
    <div className="mx-auto max-w-2xl">
      <nav aria-label="Breadcrumb" className="meta">
        <Link href="/services" className="hover:text-ink hover:underline">
          Services
        </Link>{" "}
        / <span className="text-ink">{s.name}</span>
      </nav>
      <p className="eyebrow mt-4">{s.tag}</p>
      <h1 className="h1 mt-1">{s.name}</h1>
      <p className="mt-1 muted">{s.text}</p>
      <StartServiceForm
        service={{ id: s.id, file: s.file, next: s.next }}
        audiences={AUDIENCES.map((a) => ({ id: a.id, label: a.label }))}
        defaultAuthor={user.name ?? ""}
      />
    </div>
  );
}
