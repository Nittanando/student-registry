import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Info } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { academicYearLabel } from "@/features/auth/domain";
import { CLASSIFICATION_LABEL } from "@/features/marksheet/domain";
import { FeeRing } from "@/features/student-portal/components/fee-ring";
import { dueLabel, paidPercent } from "@/features/student-portal/domain";
import { getOverview } from "@/features/student-portal/queries";
import { fromMinor } from "@/shared/lib/money";
import { prisma } from "@/shared/lib/prisma";
import { requireStudent } from "@/shared/lib/session";
import { formatCurrency, formatDate } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Overview" };

const TONE = { DISTINCTION: "indigo", MERIT: "emerald", PASS: "amber", FAIL: "rose" } as const;
const money = (minor: number) => formatCurrency(fromMinor(minor));

export default async function StudentHome() {
  const { student } = await requireStudent(); // every page guards itself; the layout is only a shell
  const now = new Date();
  const [o, me] = await Promise.all([
    getOverview(student, now),
    prisma.student.findUnique({ where: { id: student.id }, select: { academic_year: true, enrolment_status: true, programme: { select: { name: true } } } }),
  ]);
  const f = o.fees?.fees;

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[22px] font-semibold leading-7 tracking-tight">Welcome back, {student.full_name}</h1>
          <p className="text-[13px] text-muted">
            <span className="num">{student.student_id}</span> · {me?.programme.name}
            {me ? <> · Year <span className="num">{academicYearLabel(me.academic_year)}</span></> : null}
          </p>
        </div>
        {me ? <Badge tone={me.enrolment_status === "ENROLLED" ? "emerald" : "amber"} dot>{me.enrolment_status.charAt(0) + me.enrolment_status.slice(1).toLowerCase()}</Badge> : null}
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className="flex flex-col gap-4 rounded-md border border-hairline bg-card p-4" aria-label="Fees and payments summary">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Fees &amp; Payments Summary</h2>
            {f ? f.is_overdue ? <Badge tone="rose">Overdue</Badge> : f.outstanding === 0 ? <Badge tone="emerald">Account Clear</Badge> : <Badge tone="amber">Balance Due</Badge> : null}
          </div>
          {f ? (
            <div className="flex items-center gap-6">
              <FeeRing percent={paidPercent(f.billed, f.paid)} />
              <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
                <dt className="text-muted">Total Billed</dt>
                <dd className="num text-right">{money(f.billed)}</dd>
                <dt className="text-muted">Total Paid</dt>
                <dd className="num text-right">{money(f.paid)}</dd>
                <dt className="text-muted">Outstanding</dt>
                <dd className="num text-right font-medium">{money(f.outstanding)}</dd>
                {f.outstanding > 0 && o.fees ? (
                  <>
                    <dt className="text-muted">Due</dt>
                    <dd className="num text-right">{formatDate(o.fees.due_date)}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          ) : (
            <p className="text-[13px] text-muted">No fee account is set up for you yet.</p>
          )}
          <Link href="/student/fees" className="inline-flex items-center gap-1.5 text-[13px] underline-offset-4 hover:underline">
            View Full Ledger <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </article>

        <article className="flex flex-col gap-3 rounded-md border border-hairline bg-card p-4" aria-label="Open assessments">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Action Required · Open Assessments</h2>
            <Badge tone={o.action_total > 0 ? "amber" : "emerald"}>{o.action_total > 0 ? `${o.action_total} Due` : "All done"}</Badge>
          </div>
          {o.action_required.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted">Nothing to submit right now.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {o.action_required.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 rounded-md border border-hairline bg-surface px-3 py-2.5">
                  <div className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2 text-xs text-muted">
                      <span className="num">{a.module_code}</span> · {dueLabel(a.deadline, now)}
                    </span>
                    <span className="truncate text-[13px] font-medium">{a.title}</span>
                  </div>
                  <Link href={`/student/assessments?drawer=submit&id=${a.id}`} aria-label={`Upload ${a.title}`} className="shrink-0 rounded-md border border-hairline px-2.5 py-1.5 text-xs transition-colors hover:bg-subtle focus-visible:ring-2 focus-visible:ring-focus">
                    Upload Submission
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      <section aria-label="Recent published results" className="overflow-x-auto rounded-md border border-hairline bg-card">
        <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
          <h2 className="text-sm font-medium">Recent Published Results</h2>
          <Link href="/student/marksheet" className="inline-flex items-center gap-1.5 text-[13px] underline-offset-4 hover:underline">
            Full Marksheet <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>Module</TH>
              <TH>Assessment Title</TH>
              <TH className="text-right">Numeric Score</TH>
              <TH>Classification</TH>
              <TH>Last Updated</TH>
            </TR>
          </THead>
          <TBody>
            {o.recent_results.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={5} className="py-10 text-center text-muted">
                  No published results yet.
                </TD>
              </TR>
            ) : (
              o.recent_results.map((r) => (
                <TR key={r.id}>
                  <TD className="num whitespace-nowrap">{r.module_code}</TD>
                  <TD className="font-medium">{r.assessment_title}</TD>
                  <TD className="num text-right">{r.score}</TD>
                  <TD>
                    <Badge tone={TONE[r.classification]}>{CLASSIFICATION_LABEL[r.classification]}</Badge>
                  </TD>
                  <TD className="num whitespace-nowrap">{formatDate(r.updated_at)}</TD>
                </TR>
              ))
            )}
          </TBody>
        </Table>
        <p className="flex items-center gap-2 border-t border-hairline px-4 py-3 text-xs text-muted">
          <Info className="size-3.5" aria-hidden />
          Unpublished or withheld grades remain hidden until released by Registry.
        </p>
      </section>
    </main>
  );
}
