"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Grid2x2Plus, LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { logoutAction } from "@/features/auth/actions";
import { cn } from "@/shared/lib/utils";

export interface PortalNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Active only on this exact path (for the portal home). */
  exact?: boolean;
  /** Show the shell's `badgeCount` next to this item. */
  badge?: boolean;
}

function isActive(pathname: string, item: PortalNavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/**
 * Portal shell shared by staff and students: fixed 240px sidebar (slide-over below lg) and a 56px header.
 * Presentation only. It is NOT an auth boundary: every page and action guards itself.
 */
export function PortalShell({
  id,
  brand,
  homeHref,
  navLabel,
  rootLabel,
  items,
  profile,
  badgeCount = 0,
  headerRight,
  children,
}: {
  /** Unique id prefix for the sidebar (used by aria-controls). */
  id: string;
  brand: string;
  homeHref: string;
  navLabel: string;
  /** First breadcrumb segment, e.g. "Registry". */
  rootLabel: string;
  items: readonly PortalNavItem[];
  profile: { initials: string; title: string; subtitle: string };
  badgeCount?: number;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const current = items.find((item) => isActive(pathname, item));

  // Close the slide-over after navigating.
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setOpen(false));
    return () => cancelAnimationFrame(id);
  }, [pathname]);

  return (
    <div className="min-h-screen">
      {open ? (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
        />
      ) : null}

      <aside
        id={`${id}-sidebar`}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-hairline bg-card transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-hairline px-4">
          <Link href={homeHref} className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-sm border border-hairline bg-surface text-accent">
              <Grid2x2Plus className="size-4" aria-hidden />
            </span>
            <span className="text-sm font-semibold tracking-tight">{brand}</span>
          </Link>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
            className="inline-flex size-8 items-center justify-center rounded-sm text-muted hover:bg-subtle lg:hidden"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <nav aria-label={navLabel} className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {items.map((item) => {
            const active = isActive(pathname, item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center justify-between rounded-sm border px-3 py-2 text-xs font-medium transition-colors",
                  active
                    ? "border-indigo-border bg-indigo-bg text-indigo-text"
                    : "border-transparent text-muted hover:bg-subtle hover:text-foreground",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="size-4" aria-hidden />
                  {item.label}
                </span>
                {item.badge && badgeCount > 0 ? (
                  <span
                    role="status"
                    aria-label={`${badgeCount} pending`}
                    className="num rounded-sm border border-amber-border bg-amber-bg px-1.5 text-[11px] text-amber-text"
                  >
                    {badgeCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 border-t border-hairline p-3">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-hairline bg-subtle text-xs font-medium uppercase"
          >
            {profile.initials}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-xs font-medium">{profile.title}</span>
            <span className="num truncate text-[11px] text-muted">{profile.subtitle}</span>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex size-8 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-foreground"
            >
              <LogOut className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-hairline bg-surface/90 px-4 backdrop-blur lg:px-6">
          <button
            type="button"
            aria-label="Open navigation"
            aria-expanded={open}
            aria-controls={`${id}-sidebar`}
            onClick={() => setOpen(true)}
            className="inline-flex size-9 items-center justify-center rounded-sm text-muted hover:bg-subtle lg:hidden"
          >
            <Menu className="size-4" aria-hidden />
          </button>
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs">
            <span className="text-muted">{rootLabel}</span>
            <span className="text-faint">/</span>
            <span className="font-medium">{current?.label ?? items[0]?.label}</span>
          </nav>
          {headerRight ? <div className="ml-auto">{headerRight}</div> : null}
        </header>
        <div className="flex-1">{children}</div>
      </div>
    </div>
  );
}
