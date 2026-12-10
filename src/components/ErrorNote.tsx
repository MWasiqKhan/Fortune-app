import Link from "next/link";

/** Red error box. If the problem is "not enough credits", also offers a Buy credits button. */
export function ErrorNote({ message, compact }: { message: string; compact?: boolean }) {
  if (!message) return null;
  const noCredits = /not enough credits|you need \d+ credits/i.test(message);
  return (
    <div className={`rounded-lg bg-red-50 text-sm text-red-700 ${compact ? "max-w-sm p-2" : "p-3"}`}>
      <p>{message}</p>
      {noCredits && (
        <Link href="/pricing" className="btn-gold mt-2 py-1.5">
          Buy credits
        </Link>
      )}
    </div>
  );
}
