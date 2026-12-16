import { describe, expect, it } from "vitest";
import { averageScore, dueLabel, mySubmissionStatus, overallStanding, paidPercent } from "./domain";

const now = new Date("2027-03-01T10:00:00Z");
const at = (iso: string) => new Date(iso);

describe("dueLabel", () => {
  it.each([
    ["2027-03-05T09:00:00Z", "Due in 4 days"],
    ["2027-03-09T10:00:00Z", "Due in 8 days"],
    ["2027-03-02T09:00:00Z", "Due tomorrow"],
    ["2027-03-01T23:00:00Z", "Due today"],
    ["2027-03-01T10:00:00Z", "Past deadline"],
    ["2027-02-01T00:00:00Z", "Past deadline"],
  ])("%s -> %s", (iso, label) => expect(dueLabel(at(iso), now)).toBe(label));
});

describe("averageScore and overallStanding", () => {
  it("averages to one decimal and handles no grades", () => {
    expect(averageScore([])).toBeNull();
    expect(averageScore([85, 64, 74])).toBe(74.3);
    expect(averageScore([0, 100])).toBe(50);
  });
  it("classifies the average with the grade boundaries", () => {
    expect(overallStanding(null)).toBeNull();
    expect(overallStanding(74.3)).toBe("DISTINCTION");
    expect(overallStanding(69.6)).toBe("DISTINCTION"); // rounds to 70
    expect(overallStanding(69.4)).toBe("MERIT");
    expect(overallStanding(39.4)).toBe("FAIL");
    expect(overallStanding(39.5)).toBe("PASS");
  });
});

describe("misc", () => {
  it("submission status", () => {
    expect(mySubmissionStatus(null)).toBe("NOT_SUBMITTED");
    expect(mySubmissionStatus({ is_late: true })).toBe("LATE");
    expect(mySubmissionStatus({ is_late: false })).toBe("ON_TIME");
  });
  it("paid percent never reaches 100 until fully paid", () => {
    expect(paidPercent(925000, 475000)).toBe(51);
    expect(paidPercent(100, 99)).toBe(99);
    expect(paidPercent(100, 100)).toBe(100);
    expect(paidPercent(100, 250)).toBe(100);
    expect(paidPercent(0, 0)).toBe(100);
    expect(paidPercent(100, 0)).toBe(0);
  });
});
