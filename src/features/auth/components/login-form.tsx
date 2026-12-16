"use client";

import * as React from "react";
import { ArrowRight, Clock, Info } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/shared/components/ui/alert";
import { Badge, type BadgeProps } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";
import { loginAction, type FormState } from "../actions";
import { Field } from "./field";
import { PasswordInput } from "./password-input";

export interface DemoAccount {
  label: string;
  identifier: string;
  password: string;
  badge: string;
  tone: NonNullable<BadgeProps["tone"]>;
}

const initial: FormState = {};

export function LoginForm({
  demoAccounts,
  justRegistered,
}: {
  /** Only provided when DEMO_MODE=true on the server; empty otherwise. */
  demoAccounts: DemoAccount[];
  justRegistered: boolean;
}) {
  const [state, formAction, pending] = React.useActionState(loginAction, initial);
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [selected, setSelected] = React.useState<string | null>(null);
  const idRef = React.useRef<HTMLInputElement>(null);

  function pick(account: DemoAccount) {
    setIdentifier(account.identifier);
    setPassword(account.password);
    setSelected(account.identifier);
    idRef.current?.focus();
  }

  return (
    <>
      <article className="flex w-full flex-col gap-6 rounded-md border border-hairline bg-card p-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Sign in to your account</h2>
          <p className="text-[13px] text-muted">
            Enter your institutional email or Student ID to access the registry.
          </p>
        </div>

        {justRegistered ? (
          <Alert tone="success">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Registration submitted. You can sign in once Registry Staff have approved your account.
            </span>
          </Alert>
        ) : null}

        <form action={formAction} className="flex flex-col gap-4" noValidate>
          <Field id="identifier" label="Email or Student ID" error={state.fields?.identifier}>
            <Input
              ref={idRef}
              id="identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              placeholder="name@university.edu"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              aria-invalid={Boolean(state.fields?.identifier)}
              aria-describedby={state.fields?.identifier ? "identifier-error" : undefined}
              required
            />
          </Field>

          <Field id="password" label="Password" error={state.fields?.password}>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(state.fields?.password)}
              aria-describedby={state.fields?.password ? "password-error" : undefined}
              required
            />
          </Field>

          {state.error ? (
            <Alert tone={state.error.includes("pending") ? "warning" : "danger"}>
              {state.error.includes("pending") ? (
                <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
              ) : null}
              <span>{state.error}</span>
            </Alert>
          ) : null}

          <Button type="submit" size="lg" className="mt-1 w-full" disabled={pending}>
            {pending ? "Signing in…" : "Sign In"}
          </Button>
        </form>

        <div className="border-t border-hairline pt-4 text-center">
          <Link
            href="/register"
            className="inline-flex items-center gap-1 text-[13px] text-muted transition-colors hover:text-foreground"
          >
            New student? Register for an account <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </article>

      {demoAccounts.length > 0 ? (
        <>
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-hairline" />
            <span className="text-xs font-medium text-muted">Quick Demo Access</span>
            <div className="h-px flex-1 bg-hairline" />
          </div>
          <section aria-label="Quick Demo Access" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {demoAccounts.map((account) => (
              <button
                key={account.identifier}
                type="button"
                onClick={() => pick(account)}
                className={cn(
                  "flex h-full flex-col items-start justify-between gap-2 rounded-md border bg-card p-3 text-left transition-colors hover:border-hairline-strong hover:bg-elevated",
                  selected === account.identifier ? "border-accent bg-elevated" : "border-hairline",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <Badge tone={account.tone}>{account.badge}</Badge>
                  <ArrowRight className="size-3.5 text-faint" aria-hidden />
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium">{account.label}</span>
                  <span className="num text-xs text-muted">{account.identifier}</span>
                </div>
              </button>
            ))}
          </section>
        </>
      ) : null}
    </>
  );
}
