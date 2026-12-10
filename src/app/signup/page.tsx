import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthForm } from "@/components/AuthForm";
import { SIGNUP_BONUS_CREDITS } from "@/lib/config";
import { signupMode } from "@/lib/access";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  if (await getCurrentUser()) redirect("/dashboard");
  const { invite } = await searchParams;
  return (
    <AuthForm
      mode="signup"
      bonus={SIGNUP_BONUS_CREDITS}
      inviteRequired={signupMode() === "invite"}
      inviteCode={typeof invite === "string" ? invite : ""}
    />
  );
}
