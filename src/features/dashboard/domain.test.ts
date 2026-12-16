import { describe, expect, it } from "vitest";
import { daysOverdue, relativeTime, submissionHealth } from "./domain";

const now = new Date("2026-12-16T12:00:00Z");

describe("relativeTime", () => {
  it.each([
    ["2026-12-16T11:59:40Z", "just now"],
    ["2026-12-16T11:48:00Z", "12m ago"],
    ["2026-12-16T07:00:00Z", "5h ago"],
    ["2026-12-15T11:00:00Z", "1d ago"],
    ["2026-12-14T12:00:00Z", "2d ago"],
    ["2026-12-16T13:00:00Z", "just now"], // future
  ])("%s -> %s", (from, expected) => {
    expect(relativeTime(new Date(from), now)).toBe(expected);
  });
});

describe("daysOverdue", () => {
  it("counts calendar days past the due date", () => {
    expect(daysOverdue(new Date("2026-12-15T00:00:00Z"), now)).toBe(1);
    expect(daysOverdue(new Date("2026-11-16T00:00:00Z"), now)).toBe(30);
  });
  it("is 0 on the due date and never negative", () => {
    expect(daysOverdue(new Date("2026-12-16T00:00:00Z"), now)).toBe(0);
    expect(daysOverdue(new Date("2027-01-01T00:00:00Z"), now)).toBe(0);
  });
});

describe("submissionHealth", () => {
  it("flags late submissions first", () => {
    expect(submissionHealth({ late: 3, submitted: 38, expected: 42 })).toEqual({ tone: "rose", label: "3 Late" });
  });
  it("is on track otherwise, neutral with nobody expected", () => {
    expect(submissionHealth({ late: 0, submitted: 29, expected: 38 })).toEqual({ tone: "emerald", label: "On track" });
    expect(submissionHealth({ late: 0, submitted: 0, expected: 0 }).tone).toBe("neutral");
  });
});
