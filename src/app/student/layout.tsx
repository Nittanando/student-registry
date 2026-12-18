import { StudentShell } from "@/features/student-shell/student-shell";
import { academicYearLabel } from "@/features/auth/domain";
import { prisma } from "@/shared/lib/prisma";
import { getCurrentUser } from "@/shared/lib/session";

/**
 * Shell only. A layout does NOT protect anything, so every page under /student calls
 * requireStudent() itself. Anyone who is not a signed-in student just gets the bare children.
 */
export default async function StudentLayout({ children }: LayoutProps<"/student">) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT" || !user.student) return <>{children}</>;
  const year = await prisma.student.findUnique({ where: { id: user.student.id }, select: { academic_year: true } });
  const y = year?.academic_year;
  return (
    <StudentShell full_name={user.student.full_name} student_id={user.student.student_id} academic_year={y ? academicYearLabel(y) : ""}>
      {children}
    </StudentShell>
  );
}
