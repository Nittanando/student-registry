import { describe, expect, it } from "vitest";
import {
  buildPage,
  pageWindow,
  firstValues,
  paginationSchema,
  toSkipTake,
  totalPages,
} from "./pagination";

describe("paginationSchema", () => {
  it("applies defaults", () => {
    expect(paginationSchema.parse({})).toMatchObject({ page: 1, limit: 10, sort_order: "desc" });
  });

  it("coerces numeric strings", () => {
    expect(paginationSchema.parse({ page: "3", limit: "25" })).toMatchObject({ page: 3, limit: 25 });
  });

  it.each([
    [{ page: "0" }, 1],
    [{ page: "-4" }, 1],
    [{ page: "abc" }, 1],
    [{ page: "1.5" }, 1],
  ])("falls back to page 1 for invalid page %j", (raw, page) => {
    expect(paginationSchema.parse(raw).page).toBe(page);
  });

  it.each([{ limit: "0" }, { limit: "101" }, { limit: "x" }])(
    "falls back to limit 10 for invalid limit %j",
    (raw) => {
      expect(paginationSchema.parse(raw).limit).toBe(10);
    },
  );

  it("accepts the limit bounds 1 and 100", () => {
    expect(paginationSchema.parse({ limit: "1" }).limit).toBe(1);
    expect(paginationSchema.parse({ limit: "100" }).limit).toBe(100);
  });

  it("treats blank search as absent and trims", () => {
    expect(paginationSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(paginationSchema.parse({ search: "  ann " }).search).toBe("ann");
  });

  it("rejects unsafe sort_by and bad sort_order", () => {
    const r = paginationSchema.parse({ sort_by: "name; drop table", sort_order: "sideways" });
    expect(r.sort_by).toBeUndefined();
    expect(r.sort_order).toBe("desc");
  });
});

describe("firstValues", () => {
  it("takes the first of repeated params", () => {
    expect(firstValues({ page: ["2", "9"], q: undefined, a: "b" })).toEqual({
      page: "2",
      q: undefined,
      a: "b",
    });
  });
});

describe("toSkipTake / buildPage / totalPages", () => {
  it("is 1-indexed", () => {
    expect(toSkipTake({ page: 1, limit: 10 })).toEqual({ skip: 0, take: 10 });
    expect(toSkipTake({ page: 3, limit: 25 })).toEqual({ skip: 50, take: 25 });
  });

  it("builds the response envelope", () => {
    expect(buildPage([1, 2, 3], 23, { page: 3, limit: 10 })).toEqual({
      data: [1, 2, 3],
      meta: { total_count: 23, page: 3, limit: 10, count: 3 },
    });
  });

  it("never reports fewer than 1 page", () => {
    expect(totalPages({ total_count: 0, limit: 10 })).toBe(1);
    expect(totalPages({ total_count: 21, limit: 10 })).toBe(3);
  });
});

describe("pageWindow", () => {
  it("shows every page when there are few", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(2, 3)).toEqual([1, 2, 3]);
  });

  it("centres on the current page", () => {
    expect(pageWindow(5, 10)).toEqual([3, 4, 5, 6, 7]);
  });

  it("clamps at the start and the end", () => {
    expect(pageWindow(1, 10)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(10, 10)).toEqual([6, 7, 8, 9, 10]);
    expect(pageWindow(9, 10)).toEqual([6, 7, 8, 9, 10]);
  });
});
