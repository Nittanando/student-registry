import { describe, expect, it } from "vitest";
import {
  WITHHOLD_REASON_MAX,
  classify,
  needsFeeHoldConfirmation,
  normaliseVisibility,
  parseScore,
  resultStatus,
  submissionState,
} from "./domain";

describe("classify: every boundary", () => {
  it.each([
    [0, "FAIL"],
    [39, "FAIL"],
    [40, "PASS"],
    [59, "PASS"],
    [60, "MERIT"],
    [69, "MERIT"],
    [70, "DISTINCTION"],
    [100, "DISTINCTION"],
    [64, "MERIT"],
  ] as const)("%d -> %s", (score, expected) => expect(classify(score)).toBe(expected));

  it.each([-1, 101, 64.5, NaN, Infinity, 1e9])("rejects %d", (bad) => expect(() => classify(bad)).toThrow(RangeError));

  it("covers 0-100 with no gaps: every score maps to exactly one class, in order", () => {
    const order = ["FAIL", "PASS", "MERIT", "DISTINCTION"];
    let last = 0;
    for (let s = 0; s <= 100; s++) {
      const idx = order.indexOf(classify(s));
      expect(idx).toBeGreaterThanOrEqual(last);
      last = idx;
    }
  });
});

describe("parseScore", () => {
  it.each([
    ["0", 0],
    ["100", 100],
    [" 64 ", 64],
    ["007", 7],
  ])("accepts %j", (raw, score) => expect(parseScore(raw)).toEqual({ ok: true, score }));
  it.each(["", "  ", "-1", "101", "999", "64.5", "6e1", "abc", "+5", "1 000", "１２"])("rejects %j", (raw) =>
    expect(parseScore(raw).ok).toBe(false),
  );
});

describe("normaliseVisibility", () => {
  it("drops the reason when publishing", () => {
    expect(normaliseVisibility({ is_published: true, withhold_reason: "overdue" })).toEqual({ is_published: true, withhold_reason: null });
  });
  it("keeps a trimmed reason when withheld, blank becomes null, long reasons are capped", () => {
    expect(normaliseVisibility({ is_published: false, withhold_reason: "  Fee hold  " })).toEqual({ is_published: false, withhold_reason: "Fee hold" });
    expect(normaliseVisibility({ is_published: false, withhold_reason: "   " }).withhold_reason).toBeNull();
    expect(normaliseVisibility({ is_published: false }).withhold_reason).toBeNull();
    expect(normaliseVisibility({ is_published: false, withhold_reason: "x".repeat(500) }).withhold_reason).toHaveLength(WITHHOLD_REASON_MAX);
  });
});

describe("needsFeeHoldConfirmation", () => {
  it("only when publishing, with a fee hold, without confirmation", () => {
    expect(needsFeeHoldConfirmation({ publishing: true, fee_hold: true, confirmed: false })).toBe(true);
    expect(needsFeeHoldConfirmation({ publishing: true, fee_hold: true, confirmed: true })).toBe(false);
    expect(needsFeeHoldConfirmation({ publishing: false, fee_hold: true, confirmed: false })).toBe(false);
    expect(needsFeeHoldConfirmation({ publishing: true, fee_hold: false, confirmed: false })).toBe(false);
  });
});

describe("states", () => {
  it("derives submission and result status", () => {
    expect(submissionState(null)).toBe("MISSING");
    expect(submissionState({ is_late: true })).toBe("LATE");
    expect(submissionState({ is_late: false })).toBe("ON_TIME");
    expect(resultStatus(null)).toBe("NOT_GRADED");
    expect(resultStatus({ is_published: false })).toBe("WITHHELD");
    expect(resultStatus({ is_published: true })).toBe("PUBLISHED");
  });
});
