import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm, type DemoAccount } from "@/features/auth/components/login-form";
import { DEMO_ACCOUNTS } from "@/features/auth/demo-data";
import { homePathFor } from "@/features/auth/domain";
import { getCurrentUser } from "@/shared/lib/session";

export const metadata: Metadata = { title: "Sign In" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user.role));

  const { registered } = await searchParams;
  // Demo credentials are only sent to the browser when DEMO_MODE=true.
  const demoAccounts: DemoAccount[] =
    process.env.DEMO_MODE === "true" ? DEMO_ACCOUNTS.map((a) => ({ ...a })) : [];

  return <LoginForm demoAccounts={demoAccounts} justRegistered={registered === "1"} />;
}
