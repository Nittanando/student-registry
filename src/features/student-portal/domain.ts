import { classify, type Classification } from "@/features/marksheet/domain";

const DAY = 86_400_000;

/** "Due in 4 days", "Due tomorrow", "Due today" or "Past deadline"; whole days rounded up. */
export function dueLabel(deadline: Date, now: Date = new Date()): string {
  const ms = deadline.getTime() - now.getTime();
  if (ms <= 0) return "Past deadline";
  const days = Math.ceil(ms / DAY);
  if (days <= 1) return ms < DAY && deadline.getUTCDate() === now.getUTCDate() ? "Due today" : "Due tomorrow";
  return `Due in ${days} days`;
}

/** Mean of published scores rounded to one decimal, or null when there are none. */
export function averageScore(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  return Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
}

/** Overall standing from the cumulative average, using the same boundaries as a single grade. */
export function overallStanding(average: number | null): Classification | null {
  return average === null ? null : classify(Math.round(average));
}

export type SubmissionStatus = "NOT_SUBMITTED" | "ON_TIME" | "LATE";

export function mySubmissionStatus(s: { is_late: boolean } | null): SubmissionStatus {
  return s === null ? "NOT_SUBMITTED" : s.is_late ? "LATE" : "ON_TIME";
}

/** Percent of the fee paid, clamped to 0-100 (a zero fee counts as fully paid). */
export function paidPercent(billed: number, paid: number): number {
  if (billed <= 0) return 100;
  return Math.max(0, Math.min(100, Math.floor((paid / billed) * 100)));
}
