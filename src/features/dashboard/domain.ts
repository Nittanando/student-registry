/** Pure helpers for the staff dashboard. */

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** "just now", "12m ago", "5h ago", "2d ago". Times in the future read as "just now". */
export function relativeTime(from: Date, now: Date = new Date()): string {
  const diff = now.getTime() - from.getTime();
  if (diff < MIN) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MIN)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  return `${Math.floor(diff / DAY)}d ago`;
}

const startOfUtcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Whole calendar days a date is past `dueDate` (0 on the due date itself, never negative). */
export function daysOverdue(dueDate: Date, today: Date = new Date()): number {
  return Math.max(0, Math.round((startOfUtcDay(today) - startOfUtcDay(dueDate)) / DAY));
}

export type SubmissionHealth = { tone: "rose" | "emerald" | "neutral"; label: string };

/** Badge for an assessment row: late submissions need attention, otherwise on track. */
export function submissionHealth(input: { late: number; submitted: number; expected: number }): SubmissionHealth {
  if (input.late > 0) return { tone: "rose", label: `${input.late} Late` };
  if (input.expected === 0) return { tone: "neutral", label: "No students" };
  return { tone: "emerald", label: "On track" };
}
