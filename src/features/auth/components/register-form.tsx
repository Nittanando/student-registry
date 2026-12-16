"use client";

import * as React from "react";
import { Info } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Input, Select } from "@/shared/components/ui/input";
import { formatCurrency } from "@/shared/lib/utils";
import { registerAction, type FormState } from "../actions";
import { academicYearLabel } from "../domain";
import type { ProgrammeOption } from "../queries";
import { Field } from "./field";
import { PasswordInput } from "./password-input";

const initial: FormState = {};

export function RegisterForm({
  programmes,
  academicYears,
}: {
  programmes: ProgrammeOption[];
  academicYears: number[];
}) {
  const [state, formAction, pending] = React.useActionState(registerAction, initial);
  const v = state.values ?? {};
  const f = state.fields ?? {};
  const invalid = (k: string) => (f[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});

  return (
    <article className="flex w-full flex-col gap-6 rounded-md border border-hairline bg-card p-6">
      <Alert tone="info">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Self-registered accounts require Registry Staff approval before your Student ID and portal
          access are activated.
        </span>
      </Alert>

      <form key={JSON.stringify(state.values ?? null)} action={formAction} className="flex flex-col gap-4" noValidate>
        <Field id="full_name" label="Full Name" error={f.full_name}>
          <Input id="full_name" name="full_name" autoComplete="name" defaultValue={v.full_name} required {...invalid("full_name")} />
        </Field>

        <Field id="email" label="Email Address" error={f.email}>
          <Input id="email" name="email" type="email" autoComplete="email" defaultValue={v.email} required {...invalid("email")} />
        </Field>

        <Field id="date_of_birth" label="Date of Birth" error={f.date_of_birth}>
          <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={v.date_of_birth} required {...invalid("date_of_birth")} />
        </Field>

        <Field id="academic_year" label="Academic Year" error={f.academic_year}>
          <Select id="academic_year" name="academic_year" defaultValue={v.academic_year ?? String(academicYears[0])} {...invalid("academic_year")}>
            {academicYears.map((y) => (
              <option key={y} value={y}>
                {academicYearLabel(y)}
              </option>
            ))}
          </Select>
        </Field>

        <Field id="programme_id" label="Programme" error={f.programme_id}>
          <Select id="programme_id" name="programme_id" defaultValue={v.programme_id ?? ""} required {...invalid("programme_id")}>
            <option value="" disabled>
              Select a programme
            </option>
            {programmes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name} ({formatCurrency(p.tuition_fee)}/yr)
              </option>
            ))}
          </Select>
        </Field>

        <Field id="password" label="Password" error={f.password}>
          <PasswordInput id="password" name="password" autoComplete="new-password" placeholder="••••••••••••" required {...invalid("password")} />
        </Field>

        <Field id="confirm_password" label="Confirm Password" error={f.confirm_password}>
          <PasswordInput
            id="confirm_password"
            name="confirm_password"
            label="confirm password"
            autoComplete="new-password"
            placeholder="••••••••••••"
            required
            {...invalid("confirm_password")}
          />
        </Field>

        {state.error ? (
          <Alert tone="danger">
            <span>{state.error}</span>
          </Alert>
        ) : null}

        <Button type="submit" size="lg" className="mt-1 w-full" disabled={pending}>
          {pending ? "Submitting…" : "Submit Registration"}
        </Button>
      </form>

      <div className="border-t border-hairline pt-4 text-center">
        <Link href="/login" className="text-[13px] text-muted transition-colors hover:text-foreground">
          Already have an account? Sign in
        </Link>
      </div>
    </article>
  );
}
