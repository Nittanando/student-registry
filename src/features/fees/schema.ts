import { z } from "zod";
import { paginationSchema } from "@/shared/lib/pagination";
import { REFERENCE_MAX, VOID_REASON_MAX } from "./domain";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const truthy = (v: unknown) => v === "1" || v === "true" || v === "on";

/**
 * URL params for /staff/fees. The single "status" select in the UI sends payment_status;
 * the special value OVERDUE means overdue_only. Garbage falls back to defaults.
 */
export const feesQuerySchema = paginationSchema
  .extend({
    programme_id: z.preprocess(blankToUndefined, z.string().max(64).optional().catch(undefined)),
    payment_status: z.preprocess(
      blankToUndefined,
      z.enum(["PAID", "PARTIAL", "UNPAID", "OVERDUE"]).optional().catch(undefined),
    ),
    overdue_only: z.preprocess(truthy, z.boolean().catch(false)).default(false),
    /** `?drawer=pay&id=<student ref id>` */
    drawer: z.enum(["pay"]).optional().catch(undefined),
    id: z.string().max(64).optional().catch(undefined),
    notice: z.enum(["paid", "voided", "not_found", "already_voided", "reason_required"]).optional().catch(undefined),
  })
  .transform((q) => {
    const overdue_only = q.overdue_only || q.payment_status === "OVERDUE";
    const payment_status = q.payment_status === "OVERDUE" ? undefined : q.payment_status;
    return { ...q, overdue_only, payment_status };
  });
export type FeesQuery = z.infer<typeof feesQuerySchema>;

const id = z.string().trim().min(1).max(64);

export const recordPaymentSchema = z.object({
  student_ref_id: id,
  amount: z.string().max(40),
  payment_date: z.string().trim().max(10),
  reference_number: z
    .string()
    .trim()
    .min(3, "Enter the transaction reference (at least 3 characters).")
    .max(REFERENCE_MAX, `Reference must be at most ${REFERENCE_MAX} characters.`)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/, "Use letters, numbers and . _ / - only."),
});

export const voidPaymentSchema = z.object({
  payment_id: id,
  student_ref_id: id,
  return_to: z.string().max(2000).default("/staff/fees"),
  void_reason: z
    .string()
    .trim()
    .min(3, "Give a reason for voiding (at least 3 characters).")
    .max(VOID_REASON_MAX, `Reason must be at most ${VOID_REASON_MAX} characters.`),
});
