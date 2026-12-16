import Link from "next/link";
import { History } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Drawer } from "@/shared/components/ui/drawer";
import { Select } from "@/shared/components/ui/input";
import { SubmitButton } from "@/shared/components/ui/submit-button";
import { academicYearLabel } from "@/features/auth/domain";
import type { ProgrammeOption } from "@/features/auth/queries";
import { fromMinor } from "@/shared/lib/money";
import { buildHref } from "@/shared/lib/url";
import { formatCurrency, formatDate } from "@/shared/lib/utils";
import { changeStatusAction } from "../actions";
import type { StudentDetail } from "../queries";
import { ENROLMENT_STATUSES } from "../schema";
import { CreateStudentForm, EditStudentForm } from "./student-forms";

export const STATUS_TONE = { ENROLLED: "emerald", DEFERRED: "amber", WITHDRAWN: "rose", COMPLETED: "indigo" } as const;
export const STATUS_LABEL = { ENROLLED: "Enrolled", DEFERRED: "Deferred", WITHDRAWN: "Withdrawn", COMPLETED: "Completed" } as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export function CreateDrawer({ programmes, years, closeHref }: { programmes: ProgrammeOption[]; years: number[]; closeHref: string }) {
  return (
    <Drawer key="create" title="Enrol Student" closeHref={closeHref}>
      <CreateStudentForm programmes={programmes} years={years} cancelHref={closeHref} />
    </Drawer>
  );
}

export function StudentDrawer({
  student,
  mode,
  listParams,
  closeHref,
  returnTo,
}: {
  student: StudentDetail;
  mode: "view" | "edit";
  listParams: Record<string, string | undefined>;
  closeHref: string;
  returnTo: string;
}) {
  const viewHref = buildHref("/staff/students", listParams, { drawer: "view", id: student.id });
  const editHref = buildHref("/staff/students", listParams, { drawer: "edit", id: student.id });
  const fees = student.fees;

  return (
    <Drawer
      key={`${mode}-${student.id}`}
      title={mode === "edit" ? "Edit Student Record" : student.full_name}
      closeHref={mode === "edit" ? viewHref : closeHref}
      badge={
        <div className="flex items-center gap-2">
          <Badge tone={STATUS_TONE[student.enrolment_status]} dot>
            {STATUS_LABEL[student.enrolment_status]}
          </Badge>
          <span className="num text-xs text-muted">{student.student_id}</span>
        </div>
      }
      footer={
        mode === "view" ? (
          <div className="flex gap-2">
            <Button asChild variant="secondary" className="flex-1">
              <Link href={editHref}>Edit Record</Link>
            </Button>
            <Button asChild variant="ghost" className="flex-1">
              <Link href={closeHref}>Close</Link>
            </Button>
          </div>
        ) : undefined
      }
    >
      {mode === "edit" ? (
        <EditStudentForm
          student={{
            id: student.id,
            full_name: student.full_name,
            email: student.email,
            date_of_birth: student.date_of_birth.toISOString().slice(0, 10),
          }}
          returnTo={returnTo}
          cancelHref={viewHref}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="divide-y divide-hairline rounded-md border border-hairline bg-card px-4 py-3">
            <Row label="Full Name">{student.full_name}</Row>
            <Row label="Date of Birth">
              <span className="num">{student.date_of_birth.toISOString().slice(0, 10)}</span>
            </Row>
            <Row label="Email">
              <span className="num break-all text-[13px]">{student.email}</span>
            </Row>
            <Row label="Programme">
              {student.programme.name} <span className="num text-muted">{student.programme.code}</span>
            </Row>
            <Row label="Academic Year">
              <span className="num">{academicYearLabel(student.academic_year)}</span>
            </Row>
            <Row label="Fee Balance">
              {fees ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="num">{formatCurrency(fromMinor(fees.outstanding))}</span>
                  {fees.payment_status === "PAID" ? (
                    <Badge tone="emerald">Paid</Badge>
                  ) : fees.is_overdue ? (
                    <Badge tone="rose">Overdue</Badge>
                  ) : (
                    <Badge tone="amber">{fees.payment_status === "PARTIAL" ? "Part paid" : "Unpaid"}</Badge>
                  )}
                  {student.due_date && fees.payment_status !== "PAID" ? (
                    <span className="text-xs text-muted">due {formatDate(student.due_date)}</span>
                  ) : null}
                </span>
              ) : (
                <span className="text-muted">No fee account</span>
              )}
            </Row>
          </dl>

          <form action={changeStatusAction} className="flex flex-col gap-1.5">
            <input type="hidden" name="id" value={student.id} />
            <input type="hidden" name="return_to" value={returnTo} />
            <label htmlFor="enrolment_status" className="text-xs font-medium">
              Enrolment Status
            </label>
            <div className="flex gap-2">
              <Select id="enrolment_status" name="enrolment_status" defaultValue={student.enrolment_status}>
                {ENROLMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
              <SubmitButton variant="secondary" pendingText="Saving…">
                Update
              </SubmitButton>
            </div>
            <p className="text-xs text-muted">Deferred and withdrawn students cannot submit new work.</p>
          </form>

          <p className="flex items-center gap-2 text-xs text-muted">
            <History className="size-3.5" aria-hidden />
            Created {formatDate(student.created_at)}
            {student.created_by_name ? ` · ${student.created_by_name}` : ""}
          </p>
        </div>
      )}
    </Drawer>
  );
}
