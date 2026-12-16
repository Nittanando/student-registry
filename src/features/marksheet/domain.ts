/** Pure grading rules. */

export type Classification = "DISTINCTION" | "MERIT" | "PASS" | "FAIL";

export const CLASSIFICATIONS: readonly Classification[] = ["DISTINCTION", "MERIT", "PASS", "FAIL"];

export const CLASSIFICATION_LABEL: Record<Classification, string> = {
  DISTINCTION: "Distinction",
  MERIT: "Merit",
  PASS: "Pass",
  FAIL: "Fail",
};

export const CLASSIFICATION_RANGE: Record<Classification, string> = {
  DISTINCTION: "70–100",
  MERIT: "60–69",
  PASS: "40–59",
  FAIL: "0–39",
};

/** Distinction 70-100, Merit 60-69, Pass 40-59, Fail 0-39. Throws outside 0-100 or for non-integers. */
export function classify(score: number): Classification {
  if (!Number.isInteger(score) || score < 0 || score > 100) {
    throw new RangeError(`score must be an integer from 0 to 100, got ${score}`);
  }
  if (score >= 70) return "DISTINCTION";
  if (score >= 60) return "MERIT";
  if (score >= 40) return "PASS";
  return "FAIL";
}

export type ScoreCheck = { ok: true; score: number } | { ok: false; message: string };

/** Parses a typed score: a whole number from 0 to 100 (no decimals, signs or exponents). */
export function parseScore(raw: string): ScoreCheck {
  const s = raw.trim();
  if (s === "") return { ok: false, message: "Enter a score from 0 to 100." };
  if (!/^\d{1,3}$/.test(s)) return { ok: false, message: "Score must be a whole number from 0 to 100." };
  const n = Number(s);
  if (n > 100) return { ok: false, message: "Score must be between 0 and 100." };
  return { ok: true, score: n };
}

export const WITHHOLD_REASON_MAX = 200;

/** A published result carries no withhold reason; a withheld one keeps an optional, trimmed reason. */
export function normaliseVisibility(input: { is_published: boolean; withhold_reason?: string | null }): {
  is_published: boolean;
  withhold_reason: string | null;
} {
  if (input.is_published) return { is_published: true, withhold_reason: null };
  const reason = (input.withhold_reason ?? "").trim();
  return { is_published: false, withhold_reason: reason === "" ? null : reason.slice(0, WITHHOLD_REASON_MAX) };
}

/**
 * Publishing for a student with an overdue balance is allowed but needs explicit confirmation.
 * Withholding never needs it, and neither does a student without a fee hold.
 */
export function needsFeeHoldConfirmation(input: { publishing: boolean; fee_hold: boolean; confirmed: boolean }): boolean {
  return input.publishing && input.fee_hold && !input.confirmed;
}

export type SubmissionState = "ON_TIME" | "LATE" | "MISSING";

export const submissionState = (s: { is_late: boolean } | null): SubmissionState =>
  s === null ? "MISSING" : s.is_late ? "LATE" : "ON_TIME";

export type ResultStatus = "NOT_GRADED" | "PUBLISHED" | "WITHHELD";

export const resultStatus = (g: { is_published: boolean } | null): ResultStatus =>
  g === null ? "NOT_GRADED" : g.is_published ? "PUBLISHED" : "WITHHELD";
