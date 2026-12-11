import Link from "next/link";
import { AlertTriangle } from "lucide-react";

/** Error box. If the problem is "not enough credits", also offers a Buy credits button. */
export function ErrorNote({ message, compact }: { message: string; compact?: boolean }) {
  if (!message) return null;
  const noCredits = /not enough credits|you need \d+ credits/i.test(message);
  return (
    <div role="alert" className={`flex gap-2 rounded-[10px] bg-danger-bg text-[14px] text-danger ${compact ? "max-w-sm p-2.5" : "p-3"}`}>
      <AlertTriangle size={18} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden />
      <div>
        <p>{message}</p>
        {noCredits && (
          <Link href="/pricing" className="btn-primary btn-sm mt-2">
            Buy credits
          </Link>
        )}
      </div>
    </div>
  );
}
