import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthForm } from "@/components/AuthForm";
import { SIGNUP_BONUS_CREDITS } from "@/lib/config";

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  return <AuthForm mode="signup" bonus={SIGNUP_BONUS_CREDITS} />;
}
