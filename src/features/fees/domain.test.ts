import { describe, expect, it } from "vitest";
import { FEE_DUE_DAYS, feeDueDate } from "./domain";

describe("feeDueDate", () => {
  it("is 30 days after the given day, at UTC midnight", () => {
    expect(FEE_DUE_DAYS).toBe(30);
    expect(feeDueDate(new Date("2026-12-14T17:45:00Z")).toISOString()).toBe("2027-01-13T00:00:00.000Z");
  });

  it("ignores the time of day", () => {
    expect(feeDueDate(new Date("2026-06-01T00:00:00Z")).toISOString()).toBe(
      feeDueDate(new Date("2026-06-01T23:59:59Z")).toISOString(),
    );
  });

  it("crosses month and year boundaries and leap days", () => {
    expect(feeDueDate(new Date("2027-12-20T00:00:00Z")).toISOString()).toBe("2028-01-19T00:00:00.000Z");
    expect(feeDueDate(new Date("2028-02-10T00:00:00Z")).toISOString()).toBe("2028-03-11T00:00:00.000Z");
  });

  it("accepts a custom number of days", () => {
    expect(feeDueDate(new Date("2026-01-01T00:00:00Z"), 0).toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});
