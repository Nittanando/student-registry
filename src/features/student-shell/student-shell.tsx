"use client";

import { Calendar } from "lucide-react";
import { ClipboardList, CreditCard, GraduationCap, Home } from "lucide-react";
import { PortalShell, type PortalNavItem } from "@/shared/components/portal-shell";

const NAV: readonly PortalNavItem[] = [
  { href: "/student", label: "Overview", icon: Home, exact: true },
  { href: "/student/fees", label: "Fees & Payments", icon: CreditCard },
  { href: "/student/assessments", label: "Assessments", icon: ClipboardList },
  { href: "/student/marksheet", label: "My Marksheet", icon: GraduationCap },
];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Student portal shell. Presentation only; every page, action and route guards itself. */
export function StudentShell({
  full_name,
  student_id,
  academic_year,
  children,
}: {
  full_name: string;
  student_id: string | null;
  academic_year: string;
  children: React.ReactNode;
}) {
  return (
    <PortalShell
      id="student"
      brand="SMS Student Portal"
      homeHref="/student"
      navLabel="Student navigation"
      rootLabel="Student Portal"
      items={NAV}
      profile={{ initials: initials(full_name), title: full_name, subtitle: student_id ?? "" }}
      headerRight={
        <span className="num inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-card px-2.5 py-1 text-xs text-muted">
          <Calendar className="size-3.5" aria-hidden />
          {academic_year}
        </span>
      }
    >
      {children}
    </PortalShell>
  );
}
