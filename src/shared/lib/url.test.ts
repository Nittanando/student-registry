import { describe, expect, it } from "vitest";
import { buildHref, parseReturnTo } from "./url";

describe("buildHref", () => {
  it("keeps current params and adds overrides", () => {
    expect(buildHref("/staff/approvals", { search: "ann", page: "2" }, { account_status: "REJECTED" })).toBe(
      "/staff/approvals?search=ann&page=2&account_status=REJECTED",
    );
  });

  it("removes params overridden with undefined, null or empty string", () => {
    expect(
      buildHref("/x", { page: "3", drawer: "view", id: "7", q: "a" }, { drawer: undefined, id: null, q: "" }),
    ).toBe("/x?page=3");
  });

  it("returns the bare path when nothing is left", () => {
    expect(buildHref("/x", {}, { page: undefined })).toBe("/x");
  });

  it("encodes values", () => {
    expect(buildHref("/x", {}, { search: "a&b=c d" })).toBe("/x?search=a%26b%3Dc+d");
  });

  it("stringifies numbers and booleans", () => {
    expect(buildHref("/x", {}, { page: 1, flag: true })).toBe("/x?page=1&flag=true");
  });
});

describe("parseReturnTo", () => {
  const P = "/staff/approvals";

  it("accepts the allowed path and returns its params", () => {
    expect(parseReturnTo("/staff/approvals?search=a&page=2", P)).toEqual({ search: "a", page: "2" });
    expect(parseReturnTo("/staff/approvals", P)).toEqual({});
  });

  it.each([
    "https://evil.example/staff/approvals",
    "//evil.example/staff/approvals",
    "/\\evil.example",
    "/staff/students",
    "/staff/approvals/../students",
    "staff/approvals",
    "javascript:alert(1)",
    "",
  ])("rejects %j", (value) => {
    expect(parseReturnTo(value, P)).toBeNull();
  });
});
