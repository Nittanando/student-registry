import { describe, expect, it } from "vitest";
import { formatStudentId, parseStudentId } from "./domain";

describe("formatStudentId", () => {
  it("pads the sequence to 4 digits", () => {
    expect(formatStudentId(2026, 1)).toBe("SMS-2026-0001");
    expect(formatStudentId(2026, 42)).toBe("SMS-2026-0042");
    expect(formatStudentId(2026, 9999)).toBe("SMS-2026-9999");
  });

  it("widens past 9999 instead of wrapping or truncating", () => {
    expect(formatStudentId(2026, 10000)).toBe("SMS-2026-10000");
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects sequence %s", (seq) => {
    expect(() => formatStudentId(2026, seq)).toThrow(RangeError);
  });

  it.each([99, 10000, 2026.5])("rejects academic year %s", (year) => {
    expect(() => formatStudentId(year, 1)).toThrow(RangeError);
  });
});

describe("parseStudentId", () => {
  it("round-trips", () => {
    expect(parseStudentId(formatStudentId(2026, 7))).toEqual({ academic_year: 2026, sequence: 7 });
    expect(parseStudentId(" sms-2026-10000 ")).toEqual({ academic_year: 2026, sequence: 10000 });
  });

  it("rejects malformed ids", () => {
    expect(parseStudentId("SMS-26-0001")).toBeNull();
    expect(parseStudentId("SMS-2026-1")).toBeNull();
    expect(parseStudentId("ABC-2026-0001")).toBeNull();
  });
});
