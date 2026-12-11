"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { useConfirm } from "@/components/ConfirmDialog";

export function BuyButton({
  kind,
  productId,
  loggedIn,
  className = "btn-primary w-full",
  confirmText,
  children,
}: {
  kind: "plan" | "topup" | "portal";
  productId?: string;
  loggedIn: boolean;
  className?: string;
  confirmText?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    if (!loggedIn) {
      router.push("/signup");
      return;
    }
    if (confirmText && !(await ask({ title: confirmText, confirmLabel: "Yes, continue", danger: true }))) return;
    setLoading(true);
    setError("");
    try {
      const { url } =
        kind === "portal"
          ? await api<{ url: string }>("/api/billing/portal")
          : await api<{ url: string }>("/api/billing/checkout", { kind, productId });
      window.location.href = url;
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <div>
      {confirmDialog}
      <button className={className} onClick={go} disabled={loading}>
        {loading ? "Opening…" : children}
      </button>
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
