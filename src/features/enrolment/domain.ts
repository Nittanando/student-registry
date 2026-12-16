/** Pure, framework-free enrolment rules. */

const MIN_SEQUENCE_DIGITS = 4;

/** `SMS-{YEAR}-{SEQ}`, the sequence zero-padded to at least 4 digits (e.g. SMS-2026-0001). */
export function formatStudentId(academicYear: number, sequence: number): string {
  if (!Number.isInteger(academicYear) || academicYear < 1000 || academicYear > 9999) {
    throw new RangeError(`academic year must be 4 digits, got ${academicYear}`);
  }
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new RangeError(`sequence must be a positive integer, got ${sequence}`);
  }
  return `SMS-${academicYear}-${String(sequence).padStart(MIN_SEQUENCE_DIGITS, "0")}`;
}

export function parseStudentId(value: string): { academic_year: number; sequence: number } | null {
  const m = /^SMS-(\d{4})-(\d{4,})$/.exec(value.trim().toUpperCase());
  if (!m) return null;
  return { academic_year: Number(m[1]), sequence: Number(m[2]) };
}
