"use client";

import { ClipboardList, CreditCard, GraduationCap, LayoutDashboard, UserCheck, Users } from "lucide-react";
import { PortalShell, type PortalNavItem } from "@/shared/components/portal-shell";

const NAV: readonly PortalNavItem[] = [
  { href: "/staff", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/staff/students", label: "Student Directory", icon: Users },
  { href: "/staff/approvals", label: "Pending Approvals", icon: UserCheck, badge: true },
  { href: "/staff/fees", label: "Fees & Payments", icon: CreditCard },
  { href: "/staff/assessments", label: "Assessments", icon: ClipboardList },
  { href: "/staff/marksheet", label: "Marksheet & Grades", icon: GraduationCap },
];

/** Staff portal shell. Presentation only; every page and action guards itself. */
export function StaffShell({ email, pendingCount, children }: { email: string; pendingCount: number; children: React.ReactNode }) {
  return (
    <PortalShell
      id="staff"
      brand="SMS Registry"
      homeHref="/staff"
      navLabel="Registry navigation"
      rootLabel="Registry"
      items={NAV}
      badgeCount={pendingCount}
      profile={{ initials: email.slice(0, 2), title: "Registry staff", subtitle: email }}
    >
      {children}
    </PortalShell>
  );
}
