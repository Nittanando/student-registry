import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageWindow, totalPages, type PageMeta } from "@/shared/lib/pagination";
import { buildHref } from "@/shared/lib/url";
import { cn } from "@/shared/lib/utils";

const box =
  "inline-flex size-7 items-center justify-center rounded-sm border text-xs transition-colors";

/**
 * URL-synced 1-indexed pagination. Every link keeps the current filters
 * (and anything else in `params`) and only changes `page`.
 */
export function PaginationControls({
  pathname,
  params,
  meta,
}: {
  pathname: string;
  params: Record<string, string | undefined>;
  meta: PageMeta;
}) {
  const pages = totalPages(meta);
  const page = Math.min(meta.page, pages);
  const from = meta.total_count === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const to = (meta.page - 1) * meta.limit + meta.count;
  const href = (p: number) => buildHref(pathname, params, { page: p === 1 ? undefined : p, drawer: undefined, id: undefined });

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-hairline px-4 py-3">
      <span className="num text-xs text-muted">
        {meta.total_count === 0
          ? "No results"
          : `Showing ${from}–${to} of ${meta.total_count} · Page ${page} of ${pages}`}
      </span>
      <div className="flex items-center gap-1">
        {page > 1 ? (
          <Link href={href(page - 1)} aria-label="Previous page" className={cn(box, "border-hairline bg-surface text-muted hover:text-foreground")}>
            <ChevronLeft className="size-3.5" aria-hidden />
          </Link>
        ) : (
          <span aria-hidden className={cn(box, "border-hairline bg-surface text-faint opacity-50")}>
            <ChevronLeft className="size-3.5" />
          </span>
        )}
        {pageWindow(page, pages).map((p) =>
          p === page ? (
            <span key={p} aria-current="page" className={cn(box, "num border-indigo-border bg-indigo-bg text-indigo-text")}>
              {p}
            </span>
          ) : (
            <Link key={p} href={href(p)} aria-label={`Page ${p}`} className={cn(box, "num border-hairline bg-surface text-muted hover:text-foreground")}>
              {p}
            </Link>
          ),
        )}
        {page < pages ? (
          <Link href={href(page + 1)} aria-label="Next page" className={cn(box, "border-hairline bg-surface text-muted hover:text-foreground")}>
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        ) : (
          <span aria-hidden className={cn(box, "border-hairline bg-surface text-faint opacity-50")}>
            <ChevronRight className="size-3.5" />
          </span>
        )}
      </div>
    </nav>
  );
}
