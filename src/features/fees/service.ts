import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { fromMinor, sumMinor, toMinor } from "@/shared/lib/money";
import { prisma } from "@/shared/lib/prisma";
import { checkOverpayment } from "./domain";

const isUniqueViolation = (e: unknown) =>
  typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002";

export type RecordPaymentResult =
  | { ok: true; payment_id: string; remaining: number }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "overpayment"; remaining: number }
  | { ok: false; reason: "duplicate_reference" };

/**
 * Appends a payment to the ledger. The fee account row is locked (`FOR UPDATE`) while the balance
 * is checked and the payment inserted, so two simultaneous payments cannot together overpay.
 * Only ACTIVE payments count toward the balance. `reference_number` is globally unique, voided
 * payments included, so a reference can never be reused.
 */
export async function recordPayment(input: {
  student_ref_id: string;
  amount_minor: number;
  payment_date: Date;
  reference_number: string;
  actor_id: string;
}): Promise<RecordPaymentResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; total: string }[]>`
        SELECT fa.id, fa.total_amount::text AS total
        FROM fee_accounts fa
        JOIN students s ON s.id = fa.student_ref_id
        JOIN users u ON u.id = s.user_id
        WHERE s.id = ${input.student_ref_id} AND fa.is_active AND s.is_active
          AND u.role = 'STUDENT' AND u.account_status = 'ACTIVE' AND u.is_active
        FOR UPDATE OF fa`;
      const account = locked[0];
      if (!account) return { ok: false as const, reason: "not_found" as const };

      const active = await tx.payment.findMany({
        where: { fee_account_id: account.id, is_active: true },
        select: { amount: true },
      });
      const outstanding = Math.max(0, toMinor(account.total) - sumMinor(active.map((p) => p.amount)));
      const check = checkOverpayment(input.amount_minor, outstanding);
      if (!check.ok) return { ok: false as const, reason: "overpayment" as const, remaining: outstanding };

      const payment = await tx.payment.create({
        data: {
          fee_account_id: account.id,
          amount: fromMinor(input.amount_minor),
          payment_date: input.payment_date,
          reference_number: input.reference_number,
          created_by: input.actor_id,
          updated_by: input.actor_id,
        },
        select: { id: true },
      });
      return { ok: true as const, payment_id: payment.id, remaining: outstanding - input.amount_minor };
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: "duplicate_reference" };
    throw e;
  }
}

export type VoidResult = { ok: true } | { ok: false; reason: "not_found" | "already_voided" };

/**
 * Voids (never edits or deletes) a payment: is_active = false plus the reason, time and actor.
 * The conditional update means two simultaneous voids give exactly one winner.
 */
export async function voidPayment(input: {
  payment_id: string;
  student_ref_id: string;
  reason: string;
  actor_id: string;
  now?: Date;
}): Promise<VoidResult> {
  const where: Prisma.PaymentWhereInput = {
    id: input.payment_id,
    fee_account: { student_ref_id: input.student_ref_id },
  };
  const done = await prisma.payment.updateMany({
    where: { ...where, is_active: true },
    data: {
      is_active: false,
      void_reason: input.reason,
      voided_at: input.now ?? new Date(),
      updated_by: input.actor_id,
    },
  });
  if (done.count === 1) return { ok: true };
  const exists = await prisma.payment.count({ where });
  return { ok: false, reason: exists ? "already_voided" : "not_found" };
}
