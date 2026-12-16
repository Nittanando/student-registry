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
