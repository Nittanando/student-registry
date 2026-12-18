"use client";

import * as React from "react";
import Link from "next/link";
import { Field } from "@/features/auth/components/field";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { recordPaymentAction, type PaymentFormState } from "../actions";

const initial: PaymentFormState = {};

export function PaymentForm({
  student_ref_id,
  remaining,
  remainingLabel,
  today,
  returnTo,
  cancelHref,
}: {
  student_ref_id: string;
  /** Outstanding balance as "8000.00" (for the Fill Remaining shortcut). */
  remaining: string;
  remainingLabel: string;
  today: string;
  returnTo: string;
  cancelHref: string;
}) {
  const [state, action, pending] = React.useActionState(recordPaymentAction, initial);
  const amountRef = React.useRef<HTMLInputElement>(null);
  const f = state.fields ?? {};
  const v = state.values ?? {};
  const invalid = (k: string) => (f[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});
  const settled = remaining === "0.00";

  return (
    <form key={JSON.stringify(state.values ?? null)} action={action} className="flex flex-col gap-4" noValidate aria-label="Record payment">
      <input type="hidden" name="student_ref_id" value={student_ref_id} />
      <input type="hidden" name="return_to" value={returnTo} />

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="amount" className="text-xs font-medium">
            Amount (£)
          </label>
          {!settled ? (
            <button
              type="button"
              onClick={() => {
                if (amountRef.current) amountRef.current.value = remaining;
              }}
              className="rounded-sm border border-indigo-border bg-indigo-bg px-2 py-0.5 text-[11px] font-medium text-indigo-text hover:opacity-90"
            >
              Fill Remaining ({remainingLabel})
            </button>
          ) : null}
        </div>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          ref={amountRef}
          defaultValue={v.amount}
          disabled={settled}
          className="num"
          {...invalid("amount")}
        />
        {f.amount ? (
          <p id="amount-error" className="text-xs text-rose-text">
            {f.amount}
          </p>
        ) : null}
      </div>

      <Field id="payment_date" label="Payment Date" error={f.payment_date}>
        <Input id="payment_date" name="payment_date" type="date" max={today} defaultValue={v.payment_date ?? today} disabled={settled} {...invalid("payment_date")} />
      </Field>

      <Field id="reference_number" label="Reference Number" error={f.reference_number}>
        <Input
          id="reference_number"
          name="reference_number"
          autoComplete="off"
          placeholder="TXN-2026-0000"
          defaultValue={v.reference_number}
          disabled={settled}
          className="num"
          {...invalid("reference_number")}
        />
        {!f.reference_number ? <p className="text-xs text-muted">Must be unique, even across voided payments.</p> : null}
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
        <Button type="submit" className="flex-[2]" disabled={pending || settled}>
          {pending ? "Recording…" : settled ? "Fully paid" : "Confirm Payment"}
        </Button>
      </div>
    </form>
  );
}
