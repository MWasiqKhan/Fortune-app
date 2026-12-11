"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

export function AuthForm({
  mode,
  bonus = 0,
  inviteRequired = false,
  inviteCode = "",
}: {
  mode: "login" | "signup";
  bonus?: number;
  inviteRequired?: boolean;
  inviteCode?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const form = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await api(`/api/auth/${mode}`, form);
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm">
      <p className="mb-4 text-center font-serif text-2xl font-bold">
        {APP_NAME}
        <span className="block font-sans text-xs font-normal tracking-wide text-ink-soft italic">{APP_TAGLINE}</span>
      </p>
      <div className="card">
        <h1 className="h1">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-1 muted">{mode === "login" ? "Log in to continue writing." : `Get ${bonus} free credits to start.`}</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {mode === "signup" && (
            <div>
              <label className="label" htmlFor="name">Name</label>
              <input id="name" name="name" className="input" autoComplete="name" />
            </div>
          )}
          {mode === "signup" && inviteRequired && (
            <div>
              <label className="label" htmlFor="inviteCode">Invite code</label>
              <input id="inviteCode" name="inviteCode" required defaultValue={inviteCode} className="input uppercase" autoComplete="off" />
              <p className="mt-1 text-xs text-ink-soft">We are in private testing — you need an invite code to sign up.</p>
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required className="input" autoComplete="email" />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              className="input"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
            {mode === "signup" && <p className="mt-1 text-xs text-ink-soft">At least 8 characters.</p>}
          </div>
          {error && <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
          <button className="btn-primary w-full" disabled={loading}>
            {loading ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}
          </button>
        </form>
      </div>
      <p className="mt-4 text-center text-sm text-ink-soft">
        {mode === "login" ? (
          <>No account? <Link href="/signup" className="font-semibold text-ink underline">Sign up</Link></>
        ) : (
          <>Already have an account? <Link href="/login" className="font-semibold text-ink underline">Log in</Link></>
        )}
      </p>
    </div>
  );
}
