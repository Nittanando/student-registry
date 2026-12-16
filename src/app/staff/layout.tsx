import { countPendingApplications } from "@/features/auth/approvals-queries";
import { StaffShell } from "@/features/staff-shell/staff-shell";
import { getCurrentUser } from "@/shared/lib/session";

/**
 * Shell only. A layout does NOT protect anything (it does not re-render on client
 * navigation), so every page and action under /staff calls requireStaff() itself.
 * Anyone who is not signed-in staff just gets the bare children, which then redirect.
 */
export default async function StaffLayout({ children }: LayoutProps<"/staff">) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STAFF") return <>{children}</>;

  return (
    <StaffShell email={user.email} pendingCount={await countPendingApplications()}>
      {children}
    </StaffShell>
  );
}
