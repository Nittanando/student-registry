import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Info } from "lucide-react";
import { ApplicationDrawer } from "@/features/auth/components/application-drawer";
import { ApprovalsFilters } from "@/features/auth/components/approvals-filters";
import {
  countApplicationsByStatus,
  getApplication,
  listApplications,
} from "@/features/auth/approvals-queries";
import { academicYearLabel, isStudentId } from "@/features/auth/domain";
import { listOpenProgrammes } from "@/features/auth/queries";
import { approvalsQuerySchema } from "@/features/auth/schema";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { firstValues } from "@/shared/lib/pagination";
import { requireStaff } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { cn, formatDate } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Pending Approvals" };

const PATH = "/staff/approvals";

export default async function ApprovalsPage({ searchParams }: PageProps<"/staff/approvals">) {
  await requireStaff(); // every page guards itself; the layout is only a shell

  const raw = firstValues(await searchParams);
  const q = approvalsQuerySchema.parse(raw);

  const [list, counts, programmes, selected] = await Promise.all([
    listApplications(q),
    countApplicationsByStatus(),
    listOpenProgrammes(),
    q.drawer === "view" && q.id ? getApplication(q.id) : Promise.resolve(null),
  ]);

  // Params that define the list itself: carried by every link so filters and page survive.
  const listParams: Record<string, string | undefined> = {
    account_status: q.account_status,
    search: q.search,
    programme_id: q.programme_id,
    page: q.page > 1 ? String(q.page) : undefined,
  };
  const closeHref = buildHref(PATH, listParams);
  const returnTo = buildHref(PATH, listParams, { drawer: "view", id: selected?.user_id });

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight">Self-Registration Approvals</h1>
        <p className="text-[13px] text-muted">
          Verify student details before generating Student IDs and fee ledgers.
        </p>
      </header>

      {q.notice === "approved" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Registration approved.
            {q.sid && isStudentId(q.sid) ? (
              <>
                {" "}
                Student ID <span className="num">{q.sid.toUpperCase()}</span> assigned and the fee account created.
              </>
            ) : null}
          </span>
        </Alert>
      ) : null}
      {q.notice === "rejected" ? (
        <Alert tone="info">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Registration rejected. You can re-approve it from the Rejected tab.</span>
        </Alert>
      ) : null}
      {q.notice === "already_processed" ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>That application was already processed by someone else. The list has been refreshed.</span>
        </Alert>
      ) : null}

      <section aria-label="Approval queue filters" className="flex flex-wrap items-center gap-3">
        <ApprovalsFilters
          action={PATH}
          account_status={q.account_status}
          search={q.search}
          programme_id={q.programme_id}
          programmes={programmes}
        />
        <div role="tablist" aria-label="Status" className="flex rounded-md border border-hairline bg-card p-0.5">
          {(["PENDING", "REJECTED"] as const).map((status) => {
            const active = q.account_status === status;
            return (
              <Link
                key={status}
                role="tab"
                aria-selected={active}
                href={buildHref(PATH, { search: q.search, programme_id: q.programme_id }, { account_status: status })}
                className={cn(
                  "rounded-sm px-3 py-1.5 text-xs font-medium transition-colors",
                  active ? "bg-subtle text-foreground" : "text-muted hover:text-foreground",
                )}
              >
                {status === "PENDING" ? "Pending" : "Rejected"} <span className="num">({counts[status]})</span>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="flex items-start gap-4">
        <section
          aria-label={q.account_status === "PENDING" ? "Pending applications" : "Rejected applications"}
          className="min-w-0 flex-1 overflow-hidden rounded-md border border-hairline bg-card"
        >
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Applicant</TH>
                <TH>DOB</TH>
                <TH>Programme</TH>
                <TH>Year</TH>
                <TH>Submitted</TH>
                <TH>Status</TH>
                <TH className="text-right">Action</TH>
              </TR>
            </THead>
            <TBody>
              {list.data.length === 0 ? (
                <TR className="hover:bg-transparent">
                  <TD colSpan={7} className="py-12 text-center text-muted">
                    {q.search || q.programme_id
                      ? "No applications match these filters."
                      : q.account_status === "PENDING"
                        ? "No pending applications. You're all caught up."
                        : "No rejected applications."}
                  </TD>
                </TR>
              ) : (
                list.data.map((row) => (
                  <TR key={row.user_id} selected={selected?.user_id === row.user_id}>
                    <TD className="min-w-48">
                      <div className="flex flex-col">
                        <span className="font-medium">{row.full_name}</span>
                        <span className="num text-xs text-muted">{row.email}</span>
                      </div>
                    </TD>
                    <TD className="num whitespace-nowrap text-muted">{formatDate(row.date_of_birth)}</TD>
                    <TD className="num whitespace-nowrap">{row.programme.code}</TD>
                    <TD className="num whitespace-nowrap text-muted">{academicYearLabel(row.academic_year)}</TD>
                    <TD className="num whitespace-nowrap text-muted">{formatDate(row.submitted_at)}</TD>
                    <TD>
                      {row.account_status === "PENDING" ? (
                        <Badge tone="amber">Pending</Badge>
                      ) : (
                        <Badge tone="rose">Rejected</Badge>
                      )}
                    </TD>
                    <TD className="text-right">
                      <Button asChild variant="secondary" size="sm">
                        <Link
                          href={buildHref(PATH, listParams, { drawer: "view", id: row.user_id })}
                          aria-label={`Review ${row.full_name}`}
                        >
                          Review
                        </Link>
                      </Button>
                    </TD>
                  </TR>
                ))
              )}
            </TBody>
          </Table>
          <PaginationControls pathname={PATH} params={listParams} meta={list.meta} />
        </section>

        {selected ? (
          <ApplicationDrawer application={selected} closeHref={closeHref} returnTo={returnTo} />
        ) : null}
      </div>
    </main>
  );
}
