import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/features/auth/components/register-form";
import { homePathFor, selectableAcademicYears } from "@/features/auth/domain";
import { listOpenProgrammes } from "@/features/auth/queries";
import { getCurrentUser } from "@/shared/lib/session";

export const metadata: Metadata = { title: "Create Student Account" };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user.role));

  const programmes = await listOpenProgrammes();
  return (
    <>
      <div className="flex flex-col gap-1 text-center">
        <h2 className="text-lg font-semibold tracking-tight">Create Student Account</h2>
        <p className="text-[13px] text-muted">Submit your enrolment details for Registry verification.</p>
      </div>
      <RegisterForm programmes={programmes} academicYears={selectableAcademicYears()} />
    </>
  );
}
