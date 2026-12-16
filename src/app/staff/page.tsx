import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
import { daysOverdue, relativeTime, submissionHealth } from "@/features/dashboard/domain";
import { getDashboard } from "@/features/dashboard/queries";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { fromMinor } from "@/shared/lib/money";
import { requireStaff } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { cn, formatCurrency, formatDate } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Registry Dashboard" };

const money = (minor: number) => formatCurrency(fromMinor(minor));

function Kpi({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: string;
}) {
  return (
    <article className="flex flex-col gap-1.5 rounded-md border border-hairline bg-card px-4 py-3.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</span>
      <span className={cn("num text-2xl font-semibold tracking-tight", tone)}>{value}</span>
      <span className="min-h-5 text-xs text-muted">{note}</span>
    </article>
  );
}

function CardHeader({ title, href, link }: { title: string; href?: string; link?: string }) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
      <h2 className="text-sm font-medium">{title}</h2>
      {href ? (
        <Link href={href} className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-foreground">
          {link}
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      ) : null}
    </header>
  );
}

export default async function StaffHome() {
  await requireStaff(); // every page guards itself; layouts are shells only

  const now = new Date();
  const d = await getDashboard(now);
  const { ledger, assessments } = d;

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight">Registry Dashboard</h1>
        <p className="text-[13px] text-muted">What needs attention today.</p>
      </header>

      <section aria-label="Key registry metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Total Enrolled" value={d.enrolled.toLocaleString("en-GB")} note={`${d.total.toLocaleString("en-GB")} student records in total`} />
        <Kpi
          label="Pending Approvals"
          value={d.pending.toLocaleString("en-GB")}
          note={d.pending > 0 ? <Badge tone="amber">Action required</Badge> : "All caught up"}
        />
        <Kpi
          label="Overdue Fee Balance"
          value={money(ledger.overdue_balance)}
          tone={ledger.overdue_balance > 0 ? "text-rose-text" : undefined}
          note={
            ledger.overdue_accounts > 0 ? (
              <Badge tone="rose">
                {ledger.overdue_accounts} {ledger.overdue_accounts === 1 ? "student" : "students"} overdue
              </Badge>
            ) : (
              "No overdue accounts"
            )
          }
        />
        <Kpi
          label="Active Assessments"
          value={assessments.active_count.toLocaleString("en-GB")}
          note={
            assessments.active_count > 0
              ? `Across ${assessments.programme_count} ${assessments.programme_count === 1 ? "programme" : "programmes"}`
              : "None open"
          }
        />
      </section>

      <section aria-label="Priority triage and approvals" className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <article className="overflow-x-auto rounded-md border border-hairline bg-card lg:col-span-3 [&_td]:px-3 [&_th]:px-3">
          <CardHeader title="Overdue Fee Accounts (Priority Triage)" href="/staff/fees?payment_status=OVERDUE" link="View all" />
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Student ID</TH>
                <TH>Name</TH>
                <TH className="hidden 2xl:table-cell">Prog.</TH>
                <TH>Due Date</TH>
                <TH className="text-right">Overdue</TH>
                <TH className="text-right">Action</TH>
              </TR>
            </THead>
            <TBody>
              {d.overdue.length === 0 ? (
                <TR className="hover:bg-transparent">
                  <TD colSpan={5} className="py-10 text-center text-muted">
                    No overdue fee accounts.
                  </TD>
                </TR>
              ) : (
                d.overdue.map((r) => (
                  <TR key={r.student_ref_id}>
                    <TD className="num whitespace-nowrap">{r.student_id}</TD>
                    <TD className="whitespace-nowrap font-medium">{r.full_name}</TD>
                    <TD className="num hidden whitespace-nowrap 2xl:table-cell">{r.programme_code}</TD>
                    <TD className="whitespace-nowrap">
                      <span className="num text-muted">{formatDate(r.due_date)}</span>
                      <span className="ml-1.5 text-xs text-rose-text">{daysOverdue(r.due_date, now)}d late</span>
                    </TD>
                    <TD className="num whitespace-nowrap text-right text-rose-text">{money(r.outstanding)}</TD>
                    <TD className="whitespace-nowrap text-right">
                      <Button asChild variant="secondary" size="sm">
                        <Link
                          href={buildHref("/staff/fees", {}, { drawer: "pay", id: r.student_ref_id })}
                          aria-label={`Record payment for ${r.full_name}`}
                        >
                          Record Payment
                        </Link>
                      </Button>
                    </TD>
                  </TR>
                ))
              )}
            </TBody>
          </Table>
        </article>

        <article className="overflow-hidden rounded-md border border-hairline bg-card lg:col-span-2">
          <CardHeader title={`Pending Self-Registrations (${d.pending})`} href="/staff/approvals" link="Open queue" />
          {d.queue.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13px] text-muted">No pending registrations.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {d.queue.map((a) => (
                <li key={a.user_id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex items-center gap-2 text-sm">
                      <span className="truncate font-medium">{a.full_name}</span>
                      <span className="num text-xs text-muted">{a.programme.code}</span>
                    </span>
                    <span className="num truncate text-xs text-muted">
                      {a.email} · {relativeTime(a.submitted_at, now)}
                    </span>
                  </div>
                  <Button asChild variant="secondary" size="sm">
                    <Link href={buildHref("/staff/approvals", {}, { drawer: "view", id: a.user_id })} aria-label={`Review ${a.full_name}`}>
                      Review
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      <section aria-label="Recent and upcoming assessments">
        <article className="overflow-hidden rounded-md border border-hairline bg-card">
          <CardHeader title="Recent & Upcoming Assessments" href="/staff/assessments" link="Manage assessments" />
          {assessments.rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13px] text-muted">No assessments yet.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {assessments.rows.map((a) => {
                const health = submissionHealth(a);
                return (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm">
                        <span className="num text-xs text-muted">{a.module}</span> <span className="font-medium">{a.title}</span>
                      </span>
                      <span className="num flex items-center gap-1.5 text-xs text-muted">
                        <CalendarDays className="size-3.5" aria-hidden />
                        {formatDate(a.deadline)} · {a.programme_code}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="num text-xs text-muted">
                        {a.submitted}/{a.expected} submitted
                      </span>
                      <Badge tone={health.tone}>{health.label}</Badge>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </section>
    </main>
  );
}
