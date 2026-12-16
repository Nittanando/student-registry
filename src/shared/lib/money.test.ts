import { describe, expect, it } from "vitest";
import { fromMinor, sumMinor, toMinor } from "./money";

describe("toMinor", () => {
  it.each([
    ["9250", 925000],
    ["9250.5", 925050],
    ["9250.50", 925050],
    ["0.07", 7],
    ["0", 0],
    ["-12.34", -1234],
    [9250, 925000],
    ["12.300", 1230], // trailing zero beyond 2dp is fine
  ])("%j -> %d", (input, expected) => {
    expect(toMinor(input)).toBe(expected);
  });

  it("is exact where floats are not", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(toMinor("0.1") + toMinor("0.2")).toBe(toMinor("0.3"));
  });

  it.each(["", "abc", "1.2.3", "12.345", "1e3", " "])("rejects %j", (input) => {
    expect(() => toMinor(input)).toThrow(RangeError);
  });

  it("accepts Decimal-like objects", () => {
    expect(toMinor({ toString: () => "4500" })).toBe(450000);
  });
});

describe("fromMinor", () => {
  it.each([
    [925000, "9250.00"],
    [7, "0.07"],
    [0, "0.00"],
    [-1234, "-12.34"],
    [100, "1.00"],
  ])("%d -> %s", (input, expected) => {
    expect(fromMinor(input)).toBe(expected);
  });

  it("rejects fractional minor units", () => {
    expect(() => fromMinor(1.5)).toThrow(RangeError);
  });

  it("round-trips", () => {
    for (const s of ["0.00", "0.01", "99.99", "9250.00", "11500.00"]) expect(fromMinor(toMinor(s))).toBe(s);
  });
});

describe("sumMinor", () => {
  it("adds exactly", () => {
    expect(sumMinor(["4625.00", "4625.00", "0.01"])).toBe(925001);
    expect(sumMinor([])).toBe(0);
  });
});
