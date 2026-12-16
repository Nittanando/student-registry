import { describe, expect, it } from "vitest";
import { cn, formatCurrency, formatDate, formatDateTime } from "./utils";

describe("cn", () => {
  it("merges conflicting tailwind classes, last wins", () => {
    expect(cn("px-2", "px-4", false && "hidden")).toBe("px-4");
  });
});

describe("formatters", () => {
  it("formats GBP", () => {
    expect(formatCurrency(4500)).toBe("£4,500.00");
    expect(formatCurrency("12.5")).toBe("£12.50");
  });

  it("formats dates in UTC", () => {
    expect(formatDate("2026-01-15T23:30:00Z")).toBe("15 Jan 2026");
    expect(formatDateTime("2026-01-15T14:30:00Z")).toMatch(/15 Jan 2026.*14:30/);
  });
});
