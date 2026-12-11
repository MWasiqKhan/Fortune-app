"use client";

import Link from "next/link";
import { LogoLockup } from "./shell/Logo";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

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
    <div className="mx-auto max-w-md py-4 sm:py-10">
      <div className="mb-6 flex justify-center">
        <LogoLockup href="/" />
      </div>
      <div className="card sm:p-8">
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
              <p className="meta mt-1">We are in private testing — you need an invite code to sign up.</p>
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
            {mode === "signup" && <p className="meta mt-1">At least 8 characters.</p>}
          </div>
          {error && (
            <p role="alert" className="rounded-[10px] bg-danger-bg p-3 text-[14px] text-danger">
              {error}
            </p>
          )}
          <button className="btn-primary w-full" disabled={loading}>
            {loading ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}
          </button>
        </form>
      </div>
      <p className="mt-5 text-center text-[14px] text-text-muted">
        {mode === "login" ? (
          <>No account? <Link href="/signup" className="link">Sign up</Link></>
        ) : (
          <>Already have an account? <Link href="/login" className="link">Log in</Link></>
        )}
      </p>
    </div>
  );
}
