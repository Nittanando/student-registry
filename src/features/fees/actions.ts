"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors } from "@/features/auth/schema";
import { parseDateOnly } from "@/features/auth/domain";
import { fromMinor } from "@/shared/lib/money";
import { requireStaff } from "@/shared/lib/session";
import { buildHref, parseReturnTo } from "@/shared/lib/url";
import { parsePaymentAmount } from "./domain";
import { recordPaymentSchema, voidPaymentSchema } from "./schema";
import { recordPayment, voidPayment } from "./service";

const PATH = "/staff/fees";

export interface PaymentFormState {
  error?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
}

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

const startOfTodayUtc = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
};

export async function recordPaymentAction(_prev: PaymentFormState, fd: FormData): Promise<PaymentFormState> {
  const actor = await requireStaff();
  const raw = {
    student_ref_id: text(fd, "student_ref_id"),
    amount: text(fd, "amount"),
    payment_date: text(fd, "payment_date"),
    reference_number: text(fd, "reference_number"),
  };
  const returnTo = parseReturnTo(text(fd, "return_to"), PATH) ?? {};
  const values = { amount: raw.amount, payment_date: raw.payment_date, reference_number: raw.reference_number };

  const fields: Record<string, string> = {};
  const parsed = recordPaymentSchema.safeParse(raw);
  if (!parsed.success) Object.assign(fields, fieldErrors(parsed.error));
  const amount = parsePaymentAmount(raw.amount);
  if (!amount.ok) fields.amount = amount.message;
  const date = parseDateOnly(raw.payment_date);
  if (!date) fields.payment_date = "Enter a valid payment date.";
  else if (date.getTime() > startOfTodayUtc().getTime()) fields.payment_date = "Payment date cannot be in the future.";
  else if (date.getUTCFullYear() < 2000) fields.payment_date = "Enter a valid payment date.";
  if (Object.keys(fields).length || !parsed.success || !amount.ok || !date) return { fields, values };

  const result = await recordPayment({
    student_ref_id: parsed.data.student_ref_id,
    amount_minor: amount.minor,
    payment_date: date,
    reference_number: parsed.data.reference_number,
    actor_id: actor.id,
  });

  if (!result.ok) {
    switch (result.reason) {
      case "duplicate_reference":
        return { fields: { reference_number: "This reference number has already been used." }, values };
      case "overpayment":
        return {
          fields: { amount: `Amount exceeds the remaining balance of £${fromMinor(result.remaining)}.` },
          values,
        };
      default:
        return { error: "This fee account could not be found.", values };
    }
  }
  revalidatePath(PATH);
  revalidatePath("/staff/students");
  redirect(buildHref(PATH, returnTo, { drawer: "pay", id: parsed.data.student_ref_id, notice: "paid" }));
}

export async function voidPaymentAction(fd: FormData): Promise<void> {
  const actor = await requireStaff();
  const params = parseReturnTo(text(fd, "return_to"), PATH) ?? {};
  const parsed = voidPaymentSchema.safeParse({
    payment_id: text(fd, "payment_id"),
    student_ref_id: text(fd, "student_ref_id"),
    return_to: text(fd, "return_to"),
    void_reason: text(fd, "void_reason"),
  });
  const gone = { notice: "not_found", drawer: undefined, id: undefined };
  if (!parsed.success) {
    const reason = fieldErrors(parsed.error).void_reason;
    // A missing/short reason keeps the drawer open and says why; anything else is a bad request.
    redirect(
      reason
        ? buildHref(PATH, params, { drawer: "pay", id: text(fd, "student_ref_id"), notice: "reason_required" })
        : buildHref(PATH, params, gone),
    );
  }
  const r = await voidPayment({
    payment_id: parsed.data.payment_id,
    student_ref_id: parsed.data.student_ref_id,
    reason: parsed.data.void_reason,
    actor_id: actor.id,
  });
  revalidatePath(PATH);
  revalidatePath("/staff/students");
  const base = { drawer: "pay", id: parsed.data.student_ref_id };
  redirect(
    buildHref(
      PATH,
      params,
      r.ok ? { ...base, notice: "voided" } : r.reason === "already_voided" ? { ...base, notice: "already_voided" } : gone,
    ),
  );
}
