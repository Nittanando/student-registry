import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Info, Plus } from "lucide-react";
import { academicYearLabel, isStudentId, selectableAcademicYears } from "@/features/auth/domain";
import { listOpenProgrammes } from "@/features/auth/queries";
import { StudentsFilters } from "@/features/enrolment/components/students-filters";
import { CreateDrawer, STATUS_LABEL, STATUS_TONE, StudentDrawer } from "@/features/enrolment/components/student-drawer";
import { getDirectorySummary, getStudent, listStudentYears, listStudents } from "@/features/enrolment/queries";
import { studentsQuerySchema } from "@/features/enrolment/schema";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { fromMinor } from "@/shared/lib/money";
import { firstValues } from "@/shared/lib/pagination";
import { requireStaff } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { cn, formatCurrency } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Student Directory" };

const PATH = "/staff/students";
const money = (minor: number) => formatCurrency(fromMinor(minor));

function Kpi({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <article className="flex flex-col gap-1 rounded-md border border-hairline bg-card px-4 py-3">
      <span className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</span>
      <span className={cn("num text-2xl font-semibold tracking-tight", tone)}>{value.toLocaleString("en-GB")}</span>
    </article>
  );
}

export default async function StudentsPage({ searchParams }: PageProps<"/staff/students">) {
  await requireStaff(); // every page guards itself; the layout is only a shell

  const q = studentsQuerySchema.parse(firstValues(await searchParams));
  const wantsRecord = (q.drawer === "view" || q.drawer === "edit") && q.id;

  const [list, summary, programmes, filterYears, selected] = await Promise.all([
    listStudents(q),
    getDirectorySummary(),
    listOpenProgrammes(),
    listStudentYears(),
    wantsRecord ? getStudent(q.id!) : Promise.resolve(null),
  ]);

  const listParams: Record<string, string | undefined> = {
    search: q.search,
    programme_id: q.programme_id,
    academic_year: q.academic_year ? String(q.academic_year) : undefined,
    enrolment_status: q.enrolment_status,
    page: q.page > 1 ? String(q.page) : undefined,
    limit: q.limit !== 10 ? String(q.limit) : undefined,
  };
  const closeHref = buildHref(PATH, listParams);
  // With a drawer open the table is narrow, so low-value columns step aside.
  const hide = q.drawer ? "hidden" : "";
  const returnTo = buildHref(PATH, listParams, { drawer: "view", id: selected?.id });
  const createHref = buildHref(PATH, listParams, { drawer: "create", id: undefined });

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold tracking-tight">Student Directory</h1>
          <p className="text-[13px] text-muted">
            <span className="num">{summary.total.toLocaleString("en-GB")}</span> active and historical student records
          </p>
        </div>
        <Button asChild>
          <Link href={createHref}>
            <Plus className="size-4" aria-hidden />
            Enrol Student
          </Link>
        </Button>
      </header>

      {q.notice === "created" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Student enrolled.
            {q.sid && isStudentId(q.sid) ? (
              <>
                {" "}
                Student ID <span className="num">{q.sid.toUpperCase()}</span> assigned and the fee account created.
              </>
            ) : null}
          </span>
        </Alert>
      ) : null}
      {q.notice === "updated" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Student record updated.</span>
        </Alert>
      ) : null}
      {q.notice === "status_updated" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Enrolment status updated.</span>
        </Alert>
      ) : null}
      {q.notice === "not_found" ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>That student record could not be found.</span>
        </Alert>
      ) : null}

      <section aria-label="Directory summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total Students" value={summary.total} />
        <Kpi label="Enrolled" value={summary.enrolled} tone="text-emerald-text" />
        <Kpi label="Fee Holds" value={summary.fee_holds} tone={summary.fee_holds ? "text-rose-text" : undefined} />
        <Kpi label="Deferred" value={summary.deferred} tone={summary.deferred ? "text-amber-text" : undefined} />
      </section>

      <StudentsFilters
        action={PATH}
        search={q.search}
        programme_id={q.programme_id}
        academic_year={q.academic_year}
        enrolment_status={q.enrolment_status}
        programmes={programmes}
        years={filterYears}
      />

      <div className="flex items-start gap-4">
        <section aria-label="Student records" className="min-w-0 flex-1 overflow-x-auto rounded-md border border-hairline bg-card [&_td]:px-3 [&_th]:px-3">
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Student ID</TH>
                <TH>Student</TH>
                <TH>Prog.</TH>
                <TH className={hide}>Year</TH>
                <TH>Status</TH>
                <TH className={cn("text-right", hide)}>Billed</TH>
                <TH className="text-right">Paid</TH>
                <TH className="text-right">Outstanding</TH>
              </TR>
            </THead>
            <TBody>
              {list.data.length === 0 ? (
                <TR className="hover:bg-transparent">
                  <TD colSpan={8} className="py-12 text-center text-muted">
                    {q.search || q.programme_id || q.academic_year || q.enrolment_status
                      ? "No students match these filters."
                      : "No students yet. Enrol one to get started."}
                  </TD>
                </TR>
              ) : (
                list.data.map((s) => (
                  <TR key={s.id} selected={selected?.id === s.id}>
                    <TD className="num whitespace-nowrap">{s.student_id}</TD>
                    <TD className="min-w-48">
                      <div className="flex flex-col">
                        <Link
                          href={buildHref(PATH, listParams, { drawer: "view", id: s.id })}
                          aria-label={`View ${s.full_name}`}
                          className="font-medium underline-offset-4 hover:underline focus-visible:underline"
                        >
                          {s.full_name}
                        </Link>
                        <span className="num text-xs text-muted">{s.email}</span>
                      </div>
                    </TD>
                    <TD className="num whitespace-nowrap">{s.programme.code}</TD>
                    <TD className={cn("num whitespace-nowrap text-muted", hide)}>{academicYearLabel(s.academic_year)}</TD>
                    <TD>
                      <Badge tone={STATUS_TONE[s.enrolment_status]}>{STATUS_LABEL[s.enrolment_status]}</Badge>
                    </TD>
                    <TD className={cn("num whitespace-nowrap text-right", hide)}>{s.fees ? money(s.fees.billed) : "—"}</TD>
                    <TD className="num whitespace-nowrap text-right">{s.fees ? money(s.fees.paid) : "—"}</TD>
                    <TD
                      className={cn(
                        "num whitespace-nowrap text-right",
                        s.fees?.is_overdue ? "text-rose-text" : s.fees && s.fees.outstanding === 0 ? "text-emerald-text" : "",
                      )}
                    >
                      {s.fees ? money(s.fees.outstanding) : "—"}
                    </TD>
                  </TR>
                ))
              )}
            </TBody>
          </Table>
          <PaginationControls pathname={PATH} params={listParams} meta={list.meta} />
        </section>

        {q.drawer === "create" ? (
          <CreateDrawer programmes={programmes} years={selectableAcademicYears()} closeHref={closeHref} />
        ) : selected ? (
          <StudentDrawer
            student={selected}
            mode={q.drawer === "edit" ? "edit" : "view"}
            listParams={listParams}
            closeHref={closeHref}
            returnTo={returnTo}
          />
        ) : null}
      </div>
    </main>
  );
}
