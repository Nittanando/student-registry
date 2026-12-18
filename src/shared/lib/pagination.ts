import { z } from "zod";

/**
 * 1-indexed pagination contract shared by every list view and endpoint.
 * Invalid or missing URL params fall back to safe defaults instead of throwing,
 * so a hand-edited URL never crashes a page.
 */
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;

const emptyToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).catch(DEFAULT_LIMIT).default(DEFAULT_LIMIT),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional().catch(undefined)),
  sort_by: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(50).regex(/^[a-z_]+$/).optional().catch(undefined),
  ),
  sort_order: z.enum(["asc", "desc"]).catch("desc").default("desc"),
});

export type PaginationParams = z.infer<typeof paginationSchema>;

/** Query-string value as Next.js hands it to a page: string, repeated, or absent. */
export type RawSearchParams = Record<string, string | string[] | undefined>;

/** Takes the first value when a param is repeated (`?page=1&page=2`). */
export function firstValues(raw: RawSearchParams): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = Array.isArray(v) ? v[0] : v;
  return out;
}

export function toSkipTake({ page, limit }: { page: number; limit: number }) {
  return { skip: (page - 1) * limit, take: limit };
}

export interface PageMeta {
  total_count: number;
  page: number;
  limit: number;
  count: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

export function buildPage<T>(
  data: T[],
  total_count: number,
  { page, limit }: { page: number; limit: number },
): Paginated<T> {
  return { data, meta: { total_count, page, limit, count: data.length } };
}

export function totalPages(meta: Pick<PageMeta, "total_count" | "limit">): number {
  return Math.max(1, Math.ceil(meta.total_count / meta.limit));
}

/** Up to `size` page numbers centred on the current page, clamped to 1..pages. */
export function pageWindow(page: number, pages: number, size = 5): number[] {
  const start = Math.max(1, Math.min(page - Math.floor(size / 2), pages - size + 1));
  const end = Math.min(pages, start + size - 1);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}
