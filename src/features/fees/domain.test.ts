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

import { isOverdue, summarizeFees } from "./domain";

describe("summarizeFees", () => {
  const due = new Date("2026-01-15T00:00:00Z");
  const after = new Date("2026-12-14T10:00:00Z");

  it("computes billed, paid and outstanding exactly", () => {
    const s = summarizeFees({ total_amount: "9250.00", payments: ["4625.00", "4625.00"], due_date: due, today: after });
    expect(s).toEqual({ billed: 925000, paid: 925000, outstanding: 0, payment_status: "PAID", is_overdue: false });
  });

  it("flags a partly paid, past-due account as overdue", () => {
    const s = summarizeFees({ total_amount: "9250.00", payments: ["4750.00"], due_date: due, today: after });
    expect(s).toMatchObject({ outstanding: 450000, payment_status: "PARTIAL", is_overdue: true });
  });

  it("is UNPAID with no payments", () => {
    expect(summarizeFees({ total_amount: "100", payments: [], due_date: due, today: after })).toMatchObject({
      paid: 0,
      outstanding: 10000,
      payment_status: "UNPAID",
      is_overdue: true,
    });
  });

  it("never reports a negative balance", () => {
    expect(summarizeFees({ total_amount: "100", payments: ["120"], due_date: due, today: after })).toMatchObject({
      outstanding: 0,
      payment_status: "PAID",
    });
  });

  it("is exact for awkward amounts", () => {
    const s = summarizeFees({ total_amount: "0.30", payments: ["0.10", "0.20"], due_date: due, today: after });
    expect(s.outstanding).toBe(0);
  });
});

describe("isOverdue", () => {
  const due = new Date("2026-06-10T00:00:00Z");

  it("needs a balance AND a passed due date", () => {
    expect(isOverdue(100, due, new Date("2026-06-11T00:00:00Z"))).toBe(true);
    expect(isOverdue(0, due, new Date("2026-06-11T00:00:00Z"))).toBe(false); // settled
    expect(isOverdue(100, due, new Date("2026-06-09T00:00:00Z"))).toBe(false); // not yet due
  });

  it("is not overdue on the due date itself, only after it", () => {
    expect(isOverdue(100, due, new Date("2026-06-10T00:00:00Z"))).toBe(false);
    expect(isOverdue(100, due, new Date("2026-06-10T23:59:59Z"))).toBe(false);
    expect(isOverdue(100, due, new Date("2026-06-11T00:00:00Z"))).toBe(true);
  });
});

import { checkOverpayment, parsePaymentAmount } from "./domain";

describe("parsePaymentAmount", () => {
  it.each([
    ["100", 10000],
    ["0.01", 1],
    [" 4625.50 ", 462550],
  ])("accepts %j", (raw, minor) => {
    expect(parsePaymentAmount(raw)).toEqual({ ok: true, minor });
  });

  it.each(["", "  ", "0", "0.00", "-5", "abc", "1.234", "1e3", "£100", "1,000"])("rejects %j", (raw) => {
    expect(parsePaymentAmount(raw).ok).toBe(false);
  });
});

describe("checkOverpayment", () => {
  it("allows up to and including the remaining balance", () => {
    expect(checkOverpayment(800000, 800000).ok).toBe(true);
    expect(checkOverpayment(1, 800000).ok).toBe(true);
  });
  it("rejects anything above it, even by a penny", () => {
    expect(checkOverpayment(800001, 800000)).toEqual({ ok: false, message: "Amount exceeds the remaining balance." });
    expect(checkOverpayment(1, 0).ok).toBe(false);
  });
});
