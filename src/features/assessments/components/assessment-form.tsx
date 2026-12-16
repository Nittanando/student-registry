"use client";

import * as React from "react";
import Link from "next/link";
import { Field } from "@/features/auth/components/field";
import type { ProgrammeOption } from "@/features/auth/queries";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Input, Select } from "@/shared/components/ui/input";
import { createAssessmentAction, updateAssessmentAction, type AssessmentFormState } from "../actions";

const initial: AssessmentFormState = {};

/** Remount from the echoed values so a validation error never wipes a chosen <select> (React 19 form reset). */
const formKey = (s: AssessmentFormState) => JSON.stringify(s.values ?? null);

export function AssessmentForm({
  mode,
  programmes,
  defaults,
  programmeLocked,
  cancelHref,
}: {
  mode: "create" | "edit";
  programmes: ProgrammeOption[];
  defaults: { id?: string; title: string; module: string; programme_id: string; deadline: string };
  programmeLocked?: boolean;
  cancelHref: string;
}) {
  const [state, action, pending] = React.useActionState(mode === "create" ? createAssessmentAction : updateAssessmentAction, initial);
  const v = { ...defaults, ...(state.values ?? {}) };
  const f = state.fields ?? {};
  const invalid = (k: string) => (f[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});

  return (
    <form key={formKey(state)} action={action} noValidate className="flex flex-col gap-4" aria-label={mode === "create" ? "Create assessment" : "Edit assessment"}>
      {defaults.id ? <input type="hidden" name="id" value={defaults.id} /> : null}
      <Field id="title" label="Assessment Title" error={f.title}>
        <Input id="title" name="title" defaultValue={v.title} autoComplete="off" required {...invalid("title")} />
      </Field>
      <Field id="module" label="Module" error={f.module}>
        <Input id="module" name="module" defaultValue={v.module} placeholder="CS101 - Database Systems" autoComplete="off" required {...invalid("module")} />
      </Field>
      <Field id="programme_id" label="Programme" error={f.programme_id}>
        {programmeLocked ? <input type="hidden" name="programme_id" value={v.programme_id} /> : null}
        <Select id="programme_id" name={programmeLocked ? undefined : "programme_id"} defaultValue={v.programme_id} disabled={programmeLocked} required {...invalid("programme_id")}>
          <option value="" disabled>
            Select a programme
          </option>
          {programmes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} — {p.name}
            </option>
          ))}
        </Select>
        {programmeLocked ? <p className="text-xs text-muted">Locked: students have already submitted work for this assessment.</p> : null}
      </Field>
      <Field id="deadline" label="Submission Deadline (UTC)" error={f.deadline}>
        <Input id="deadline" name="deadline" type="datetime-local" defaultValue={v.deadline} required {...invalid("deadline")} />
        <p className="text-xs text-muted">Work submitted after this moment is flagged Late. Changing it later never changes existing flags.</p>
      </Field>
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
          {pending ? "Saving…" : mode === "create" ? "Create Assessment" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
