"use client";

import * as React from "react";
import Link from "next/link";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Input, Select } from "@/shared/components/ui/input";
import { Field } from "@/features/auth/components/field";
import { PasswordInput } from "@/features/auth/components/password-input";
import { academicYearLabel } from "@/features/auth/domain";
import type { ProgrammeOption } from "@/features/auth/queries";
import { formatCurrency } from "@/shared/lib/utils";
import { createStudentAction, updateStudentAction, type StudentFormState } from "../actions";

const initial: StudentFormState = {};

/**
 * React 19 resets an action form after it runs, and a <select> whose `defaultValue` changed in the
 * same update snaps back to its old default. Remounting from the echoed values avoids that, so a
 * validation error never wipes what the user already chose.
 */
const formKey = (state: StudentFormState) => JSON.stringify(state.values ?? null);

function useInvalid(state: StudentFormState) {
  const f = state.fields ?? {};
  return { f, invalid: (k: string) => (f[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {}) };
}

export function CreateStudentForm({
  programmes,
  years,
  cancelHref,
}: {
  programmes: ProgrammeOption[];
  years: number[];
  cancelHref: string;
}) {
  const [state, action, pending] = React.useActionState(createStudentAction, initial);
  const v = state.values ?? {};
  const { f, invalid } = useInvalid(state);
  return (
    <form key={formKey(state)} action={action} className="flex flex-col gap-4" noValidate aria-label="Enrol student">
      <Field id="full_name" label="Full Name" error={f.full_name}>
        <Input id="full_name" name="full_name" defaultValue={v.full_name} autoComplete="off" required {...invalid("full_name")} />
      </Field>
      <Field id="email" label="Email Address" error={f.email}>
        <Input id="email" name="email" type="email" defaultValue={v.email} autoComplete="off" required {...invalid("email")} />
      </Field>
      <Field id="date_of_birth" label="Date of Birth" error={f.date_of_birth}>
        <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={v.date_of_birth} required {...invalid("date_of_birth")} />
      </Field>
      <Field id="academic_year" label="Academic Year" error={f.academic_year}>
        <Select id="academic_year" name="academic_year" defaultValue={v.academic_year ?? String(years[0])} {...invalid("academic_year")}>
          {years.map((y) => (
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
              {p.code} — {p.name} ({formatCurrency(p.tuition_fee)})
            </option>
          ))}
        </Select>
      </Field>
      <Field id="password" label="Initial Password" error={f.password}>
        <PasswordInput id="password" name="password" autoComplete="new-password" required {...invalid("password")} />
      </Field>
      <p className="text-xs text-muted">
        The account is active immediately. A Student ID and the programme fee account are created on save. Share the
        initial password with the student securely.
      </p>
      {state.error ? (
        <Alert tone="danger">
          <span>{state.error}</span>
        </Alert>
      ) : null}
      <div className="flex gap-2">
        <Button asChild variant="secondary" className="flex-1">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        <Button type="submit" className="flex-[2]" disabled={pending}>
          {pending ? "Enrolling…" : "Enrol Student"}
        </Button>
      </div>
    </form>
  );
}

export function EditStudentForm({
  student,
  returnTo,
  cancelHref,
}: {
  student: { id: string; full_name: string; email: string; date_of_birth: string };
  returnTo: string;
  cancelHref: string;
}) {
  const [state, action, pending] = React.useActionState(updateStudentAction, initial);
  const v = { ...student, ...(state.values ?? {}) };
  const { f, invalid } = useInvalid(state);
  return (
    <form key={formKey(state)} action={action} className="flex flex-col gap-4" noValidate aria-label="Edit student record">
      <input type="hidden" name="id" value={student.id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <Field id="full_name" label="Full Name" error={f.full_name}>
        <Input id="full_name" name="full_name" defaultValue={v.full_name} required {...invalid("full_name")} />
      </Field>
      <Field id="email" label="Email Address" error={f.email}>
        <Input id="email" name="email" type="email" defaultValue={v.email} required {...invalid("email")} />
      </Field>
      <Field id="date_of_birth" label="Date of Birth" error={f.date_of_birth}>
        <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={v.date_of_birth} required {...invalid("date_of_birth")} />
      </Field>
      <p className="text-xs text-muted">
        Programme and academic year are fixed after enrolment because they determine the Student ID and the fee.
      </p>
      {state.error ? (
        <Alert tone="danger">
          <span>{state.error}</span>
        </Alert>
      ) : null}
      <div className="flex gap-2">
        <Button asChild variant="secondary" className="flex-1">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        <Button type="submit" className="flex-[2]" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
