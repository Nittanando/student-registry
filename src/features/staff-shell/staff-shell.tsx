"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  CreditCard,
  GraduationCap,
  Grid2x2Plus,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { logoutAction } from "@/features/auth/actions";
import { cn } from "@/shared/lib/utils";

const NAV = [
  { href: "/staff", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/staff/students", label: "Student Directory", icon: Users },
  { href: "/staff/approvals", label: "Pending Approvals", icon: UserCheck, badge: true },
  { href: "/staff/fees", label: "Fees & Payments", icon: CreditCard },
  { href: "/staff/assessments", label: "Assessments", icon: ClipboardList },
  { href: "/staff/marksheet", label: "Marksheet & Grades", icon: GraduationCap },
] as const;

function isActive(pathname: string, item: (typeof NAV)[number]) {
  return "exact" in item && item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/**
 * Staff portal shell: fixed 240px sidebar (slide-over below lg) and a 56px header.
 * Presentation only. It is NOT an auth boundary: every page and action guards itself.
 */
export function StaffShell({
  email,
  pendingCount,
  children,
}: {
  email: string;
  pendingCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const current = NAV.find((item) => isActive(pathname, item));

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
        id="staff-sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-hairline bg-card transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-hairline px-4">
          <Link href="/staff" className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-sm border border-hairline bg-surface text-accent">
              <Grid2x2Plus className="size-4" aria-hidden />
            </span>
            <span className="text-sm font-semibold tracking-tight">SMS Registry</span>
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

        <nav aria-label="Registry navigation" className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {NAV.map((item) => {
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
                {"badge" in item && item.badge && pendingCount > 0 ? (
                  <span
                    role="status"
                    aria-label={`${pendingCount} pending`}
                    className="num rounded-sm border border-amber-border bg-amber-bg px-1.5 text-[11px] text-amber-text"
                  >
                    {pendingCount}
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
            {email.slice(0, 2)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs font-medium">Registry staff</span>
            <span className="num truncate text-[11px] text-muted">{email}</span>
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
            aria-controls="staff-sidebar"
            onClick={() => setOpen(true)}
            className="inline-flex size-9 items-center justify-center rounded-sm text-muted hover:bg-subtle lg:hidden"
          >
            <Menu className="size-4" aria-hidden />
          </button>
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs">
            <span className="text-muted">Registry</span>
            <span className="text-faint">/</span>
            <span className="font-medium">{current?.label ?? "Dashboard"}</span>
          </nav>
        </header>
        <div className="flex-1">{children}</div>
      </div>
    </div>
  );
}
