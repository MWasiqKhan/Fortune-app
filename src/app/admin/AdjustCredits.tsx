"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

export function AdjustCredits({ userId }: { userId: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  async function submit(sign: 1 | -1) {
    const n = Math.abs(parseInt(amount, 10));
    if (!n) return setMsg("Enter an amount");
    setLoading(true);
    setMsg("");
    try {
      await api(`/api/admin/users/${userId}/credits`, { amount: sign * n, note });
      setAmount("");
      setNote("");
      setMsg(sign > 0 ? `Added ${n}` : `Removed up to ${n}`);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" min={1} placeholder="Credits" className="input sm:w-28" />
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" className="input sm:w-44" />
      <div className="flex gap-2">
        <button className="btn-primary flex-1 py-2" disabled={loading} onClick={() => submit(1)}>+ Add</button>
        <button className="btn-danger flex-1 py-2" disabled={loading} onClick={() => submit(-1)}>− Remove</button>
      </div>
      {msg && <span className="text-xs text-ink-soft">{msg}</span>}
    </div>
  );
}
