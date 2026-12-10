"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

export function CreateInvite() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [maxUses, setMaxUses] = useState("5");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  async function create() {
    setLoading(true);
    setMsg("");
    try {
      const { invite } = await api<{ invite: { code: string } }>("/api/admin/invites", { code: code || undefined, maxUses, note });
      setMsg(`Created ${invite.code}`);
      setCode("");
      setNote("");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card flex flex-col gap-2 sm:flex-row sm:items-end">
      <div>
        <label className="label">Code (empty = random)</label>
        <input value={code} onChange={(e) => setCode(e.target.value)} className="input uppercase sm:w-40" placeholder="e.g. BETA2026" />
      </div>
      <div>
        <label className="label">Max uses</label>
        <input value={maxUses} onChange={(e) => setMaxUses(e.target.value)} type="number" min={1} className="input sm:w-24" />
      </div>
      <div className="flex-1">
        <label className="label">Note (who is it for?)</label>
        <input value={note} onChange={(e) => setNote(e.target.value)} className="input" />
      </div>
      <button className="btn-primary" onClick={create} disabled={loading}>+ Create code</button>
      {msg && <span className="text-xs text-ink-soft">{msg}</span>}
    </div>
  );
}

export function ToggleInvite({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <button
      className={active ? "btn-danger px-3 py-1.5 text-xs" : "btn-outline px-3 py-1.5 text-xs"}
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        await api(`/api/admin/invites/${id}`, { active: !active }, "PATCH").catch(() => {});
        setLoading(false);
        router.refresh();
      }}
    >
      {active ? "Disable" : "Enable"}
    </button>
  );
}

export function CopyLink({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn-outline px-3 py-1.5 text-xs"
      onClick={async () => {
        await navigator.clipboard.writeText(`${window.location.origin}/signup?invite=${encodeURIComponent(code)}`);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied ✓" : "Copy signup link"}
    </button>
  );
}
