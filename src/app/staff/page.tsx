import type { Metadata } from "next";
import { requireStaff } from "@/shared/lib/session";

export const metadata: Metadata = { title: "Registry Dashboard" };

// Placeholder until the dashboard (mockup screen 3) is ported.
export default async function StaffHome() {
  const user = await requireStaff(); // every page guards itself; layouts are shells only
  return (
    <main className="flex flex-col gap-1 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-tight">Registry Dashboard</h1>
      <p className="text-[13px] text-muted">
        Signed in as <span className="num">{user.email}</span>
      </p>
    </main>
  );
}
