"use client";

import { useState } from "react";
import { api } from "@/lib/client";

type Probe = { provider: string; configured: boolean; model: string; endpoint: string; status: number | null; ok: boolean; seconds: number; raw: string };

/** Admin only: makes ONE real image request per provider and shows the raw answer. */
export function ImageProviderTest() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ order: string[]; probes: Probe[] } | null>(null);
  const [error, setError] = useState("");
  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-[20px] font-semibold">Image provider test</h2>
          <p className="muted">One small real image per provider with the live settings (costs about one low-quality image). Shows the raw answer.</p>
        </div>
        <button
          className="btn-primary"
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            setError("");
            try {
              setResult(await api("/api/admin/image-test"));
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setLoading(false);
            }
          }}
        >
          {loading ? "Testing… (up to a minute)" : "Run image test"}
        </button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {result && (
        <div className="space-y-3">
          <p className="text-xs text-ink-soft">IMAGE_PROVIDERS order: {result.order.join(" → ") || "(empty)"}</p>
          {result.probes.map((p) => (
            <div key={p.provider} className={`rounded-[12px] border p-3 text-[14px] ${p.ok ? "border-success/40 bg-success-bg" : "border-danger/40 bg-danger-bg"}`}>
              <p className="font-semibold">
                <span className={p.ok ? "badge-success" : "badge-danger"}>{p.ok ? "OK" : "Failed"}</span> {p.provider} · model <code>{p.model || "—"}</code> · HTTP {p.status ?? "—"} · {p.seconds}s
              </p>
              <p className="text-xs text-ink-soft">{p.endpoint}</p>
              <pre className="mt-2 max-h-64 overflow-auto text-xs whitespace-pre-wrap break-words">{p.raw}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
