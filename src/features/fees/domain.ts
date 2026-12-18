import { sumMinor, toMinor } from "@/shared/lib/money";

/** Pure, framework-free fee rules. */

/**
 * A new fee account is due this many days after the student is approved/enrolled.
 * The spec does not define a due date; this is the project default. Change it here.
 */
export const FEE_DUE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `from` + FEE_DUE_DAYS, as a UTC calendar date (time of day dropped). */
export function feeDueDate(from: Date, days: number = FEE_DUE_DAYS): Date {
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  return new Date(start + days * DAY_MS);
}

// ───────────── Balances ─────────────

export type PaymentStatus = "PAID" | "PARTIAL" | "UNPAID";

/** All amounts are integer minor units (pence); see `@/shared/lib/money`. */
export interface FeeSummary {
  billed: number;
  paid: number;
  outstanding: number;
  payment_status: PaymentStatus;
  is_overdue: boolean;
}

const startOfUtcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/**
 * Overdue means BOTH `outstanding > 0` AND `today > due_date`, compared as calendar dates:
 * an account due today is not overdue until tomorrow, and a settled account never is.
 */
export function isOverdue(outstanding: number, dueDate: Date, today: Date = new Date()): boolean {
  return outstanding > 0 && startOfUtcDay(today) > startOfUtcDay(dueDate);
}

/**
 * `payments` must already be the ACTIVE ones: voided payments (is_active = false) never count
 * toward balances, overpayment checks or the overdue flag.
 */
export function summarizeFees(input: {
  total_amount: string | { toString(): string };
  payments: ReadonlyArray<{ toString(): string }>;
  due_date: Date;
  today?: Date;
}): FeeSummary {
  const billed = sumMinor([input.total_amount]);
  const paid = sumMinor([...input.payments]);
  const outstanding = Math.max(0, billed - paid);
  const payment_status: PaymentStatus = outstanding === 0 ? "PAID" : paid === 0 ? "UNPAID" : "PARTIAL";
  return {
    billed,
    paid,
    outstanding,
    payment_status,
    is_overdue: isOverdue(outstanding, input.due_date, input.today),
  };
}

// ───────────── Payment input rules ─────────────

export const REFERENCE_MAX = 64;
export const VOID_REASON_MAX = 500;

export type AmountCheck = { ok: true; minor: number } | { ok: false; message: string };

/** Parses a typed amount: positive, at most 2 decimals, no exponent or currency symbols. */
export function parsePaymentAmount(raw: string): AmountCheck {
  const s = raw.trim();
  if (s === "") return { ok: false, message: "Enter an amount." };
  let minor: number;
  try {
    minor = toMinor(s);
  } catch {
    return { ok: false, message: "Enter a valid amount with at most 2 decimal places." };
  }
  if (minor <= 0) return { ok: false, message: "Amount must be greater than zero." };
  return { ok: true, minor };
}

/** A payment may not exceed what is still owed (active payments only). */
export function checkOverpayment(amountMinor: number, outstandingMinor: number): AmountCheck {
  if (amountMinor > outstandingMinor) {
    return { ok: false, message: "Amount exceeds the remaining balance." };
  }
  return { ok: true, minor: amountMinor };
}
