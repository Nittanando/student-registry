import type { Metadata } from "next";
import { logoutAction } from "@/features/auth/actions";
import { Button } from "@/shared/components/ui/button";
import { requireStudent } from "@/shared/lib/session";

export const metadata: Metadata = { title: "Overview" };

// Placeholder until the student shell and overview are ported from the mockups.
export default async function StudentHome() {
  const user = await requireStudent(); // every page guards itself; layouts are shells only
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4 rounded-md border border-hairline bg-card p-8 text-center">
        <h1 className="text-[22px] font-semibold leading-7 tracking-tight">
          Welcome back, {user.student.full_name}
        </h1>
        <p className="text-muted">
          Student ID <span className="num">{user.student.student_id}</span>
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
