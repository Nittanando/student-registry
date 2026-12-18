/** Pure, framework-free auth rules. */

export const NOT_APPROVED_MESSAGE =
  "Your registration was not approved. Please contact the Registry Office.";
export const PENDING_MESSAGE =
  "Your registration is currently pending Registry Staff approval.";
export const INVALID_CREDENTIALS_MESSAGE = "Invalid email, Student ID or password.";
export const EMAIL_TAKEN_MESSAGE = "An account with this email already exists. Sign in instead.";

/** Matches an SMS ID such as SMS-2026-0001 (case-insensitive input). */
const STUDENT_ID_RE = /^SMS-\d{4}-\d{4,}$/i;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isStudentId(value: string): boolean {
  return STUDENT_ID_RE.test(value.trim());
}

export function normalizeStudentId(value: string): string {
  return value.trim().toUpperCase();
}

export type Role = "STAFF" | "STUDENT";

export function homePathFor(role: Role): "/staff" | "/student" {
  return role === "STAFF" ? "/staff" : "/student";
}

export type Identifier =
  | { kind: "email"; value: string }
  | { kind: "student_id"; value: string };

/** Login accepts either an email address or a Student ID. */
export function parseIdentifier(raw: string): Identifier {
  const trimmed = raw.trim();
  if (isStudentId(trimmed)) return { kind: "student_id", value: normalizeStudentId(trimmed) };
  return { kind: "email", value: normalizeEmail(trimmed) };
}

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 72; // bcrypt ignores everything past 72 bytes

/** Returns an error message, or null when the password is acceptable. */
export function passwordPolicyError(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} bytes.`;
  }
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return "Password must contain at least one letter and one number.";
  }
  return null;
}

/** Academic years are stored as the start year (2026 = "2026/2027"). */
export function academicYearLabel(startYear: number): string {
  return `${startYear}/${startYear + 1}`;
}

/** Years offered at self-registration: the current academic year and the next. */
export function selectableAcademicYears(now: Date = new Date()): number[] {
  // Academic years start in September (month index 8).
  const current = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return [current, current + 1];
}

/** `YYYY-MM-DD` parsed as a UTC date; null if malformed or not a real calendar date. */
export function parseDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
  return d;
}

export function isPlausibleDateOfBirth(dob: Date, now: Date = new Date()): boolean {
  const oldest = new Date(Date.UTC(now.getUTCFullYear() - 100, 0, 1));
  const youngest = new Date(Date.UTC(now.getUTCFullYear() - 14, now.getUTCMonth(), now.getUTCDate()));
  return dob >= oldest && dob <= youngest;
}

/** Minutes to show in a "try again" message, never less than 1. */
export function retryMinutes(retryAfterSeconds: number): number {
  return Math.max(1, Math.ceil(retryAfterSeconds / 60));
}
