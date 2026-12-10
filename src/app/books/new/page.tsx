import { pageUser } from "@/lib/auth";
import { NewBookForm } from "./NewBookForm";

export default async function NewBookPage() {
  await pageUser();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="h1">Start a new book</h1>
      <p className="mt-1 muted">Tell us about your book. Creating it is free — the outline is the first AI step.</p>
      <NewBookForm />
    </div>
  );
}
