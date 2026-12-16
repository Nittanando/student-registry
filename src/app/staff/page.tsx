import type { Metadata } from "next";
import { logoutAction } from "@/features/auth/actions";
import { Button } from "@/shared/components/ui/button";
import { requireStaff } from "@/shared/lib/session";

export const metadata: Metadata = { title: "Registry Dashboard" };

// Placeholder until the staff shell and dashboard are ported from the mockups.
export default async function StaffHome() {
  const user = await requireStaff(); // every page guards itself; layouts are shells only
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4 rounded-md border border-hairline bg-card p-8 text-center">
        <h1 className="text-[22px] font-semibold leading-7 tracking-tight">Registry Dashboard</h1>
        <p className="text-muted">
          Signed in as <span className="num">{user.email}</span>
        </p>
        <form action={logoutAction}>
          <Button type="submit" variant="secondary">
            Sign out
          </Button>
        </form>
      </div>
    </main>
  );
}
