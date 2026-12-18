import { describe, expect, it } from "vitest";
import {
  academicYearLabel,
  isPlausibleDateOfBirth,
  isStudentId,
  normalizeEmail,
  parseDateOnly,
  parseIdentifier,
  passwordPolicyError,
  retryMinutes,
  selectableAcademicYears,
} from "./domain";

describe("parseIdentifier", () => {
  it("treats an SMS ID as a student id, case-insensitively", () => {
    expect(parseIdentifier(" sms-2026-0001 ")).toEqual({ kind: "student_id", value: "SMS-2026-0001" });
  });

  it("treats anything else as an email, lower-cased and trimmed", () => {
    expect(parseIdentifier("  Staff@Registry.EDU ")).toEqual({ kind: "email", value: "staff@registry.edu" });
  });

  it("does not mistake near-misses for student ids", () => {
    expect(isStudentId("SMS-26-1")).toBe(false);
    expect(isStudentId("SMS-2026-")).toBe(false);
    expect(isStudentId("XSMS-2026-0001")).toBe(false);
  });
});

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail("  A@B.Com ")).toBe("a@b.com");
  });
});

describe("passwordPolicyError", () => {
  it.each([
    ["short1", /at least 10/],
    ["onlyletterspassword", /letter and one number/],
    ["1234567890123", /letter and one number/],
  ])("rejects %s", (pw, msg) => {
    expect(passwordPolicyError(pw)).toMatch(msg);
  });

  it("rejects passwords over 72 bytes (bcrypt truncation)", () => {
    expect(passwordPolicyError("a1".repeat(40))).toMatch(/at most 72/);
    expect(passwordPolicyError("é1".repeat(20) + "abcdefghijklmnop")).toMatch(/at most 72/);
  });

  it("accepts a reasonable password and the boundary lengths", () => {
    expect(passwordPolicyError("StudentPortal!2026")).toBeNull();
    expect(passwordPolicyError("abcdefghi1")).toBeNull(); // 10
    expect(passwordPolicyError("a1" + "b".repeat(70))).toBeNull(); // 72
  });
});

describe("academic years", () => {
  it("labels start years", () => {
    expect(academicYearLabel(2026)).toBe("2026/2027");
  });

  it("offers the current and next academic year", () => {
    expect(selectableAcademicYears(new Date("2026-12-14T00:00:00Z"))).toEqual([2026, 2027]);
    expect(selectableAcademicYears(new Date("2026-03-01T00:00:00Z"))).toEqual([2025, 2026]);
    expect(selectableAcademicYears(new Date("2026-09-01T00:00:00Z"))).toEqual([2026, 2027]);
    expect(selectableAcademicYears(new Date("2026-08-31T00:00:00Z"))).toEqual([2025, 2026]);
  });
});

describe("parseDateOnly / isPlausibleDateOfBirth", () => {
  it("parses real dates only", () => {
    expect(parseDateOnly("2003-08-14")?.toISOString()).toBe("2003-08-14T00:00:00.000Z");
    expect(parseDateOnly("2003-02-30")).toBeNull();
    expect(parseDateOnly("14/08/2003")).toBeNull();
    expect(parseDateOnly("")).toBeNull();
  });

  it("bounds the age between 14 and 100 years", () => {
    const now = new Date("2026-12-14T00:00:00Z");
    expect(isPlausibleDateOfBirth(new Date("2003-08-14T00:00:00Z"), now)).toBe(true);
    expect(isPlausibleDateOfBirth(new Date("2026-01-01T00:00:00Z"), now)).toBe(false); // future-ish / infant
    expect(isPlausibleDateOfBirth(new Date("2012-12-14T00:00:00Z"), now)).toBe(true); // exactly 14
    expect(isPlausibleDateOfBirth(new Date("2012-12-15T00:00:00Z"), now)).toBe(false);
    expect(isPlausibleDateOfBirth(new Date("1900-01-01T00:00:00Z"), now)).toBe(false);
  });
});

describe("retryMinutes", () => {
  it("rounds up and never shows 0", () => {
    expect(retryMinutes(0)).toBe(1);
    expect(retryMinutes(61)).toBe(2);
    expect(retryMinutes(900)).toBe(15);
  });
});
