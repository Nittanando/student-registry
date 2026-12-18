import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Download, Info } from "lucide-react";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { maxFileBytes } from "@/features/assessments/domain";
import { SearchForm } from "@/features/student-portal/components/search-form";
import { SubmitDrawer } from "@/features/student-portal/components/submit-drawer";
import { dueLabel } from "@/features/student-portal/domain";
import { getMyAssessment, getMyAssessments } from "@/features/student-portal/queries";
import { myAssessmentsQuerySchema } from "@/features/student-portal/schema";
import { firstValues } from "@/shared/lib/pagination";
import { requireStudent } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { cn, formatDateTime } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Assessments" };

const PATH = "/student/assessments";
const PILLS = [
  { value: undefined, label: "All" },
  { value: "OPEN", label: "Open" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "PAST_DEADLINE", label: "Past Deadline" },
] as const;

export default async function StudentAssessmentsPage({ searchParams }: PageProps<"/student/assessments">) {
  const { student } = await requireStudent();
  const q = myAssessmentsQuerySchema.parse(firstValues(await searchParams));
  const now = new Date();
  const [list, selected] = await Promise.all([
    getMyAssessments(student, q, now), // own programme and own submissions only
    q.drawer === "submit" && q.id ? getMyAssessment(student, q.id, now) : Promise.resolve(null),
  ]);

  const listParams: Record<string, string | undefined> = {
    search: q.search,
    status: q.status,
    page: q.page > 1 ? String(q.page) : undefined,
    limit: q.limit !== 10 ? String(q.limit) : undefined,
  };
  const closeHref = buildHref(PATH, listParams);
  const returnTo = closeHref;
  const hide = q.drawer ? "hidden" : "";
  const missing = q.drawer === "submit" && q.id && !selected;

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-tight">Assessments</h1>

      {q.notice ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{q.notice === "replaced" ? "Your submission was replaced." : "Your work was submitted."}</span>
        </Alert>
      ) : null}
      {missing ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>That assessment could not be found.</span>
        </Alert>
      ) : null}

      <SearchForm action={PATH} label="Assessment search" placeholder="Search title or module" search={q.search} />

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {PILLS.map((p) => {
          const active = q.status === p.value;
          return (
            <Link
              key={p.label}
              href={buildHref(PATH, { search: q.search, limit: listParams.limit }, { status: p.value })}
              aria-current={active ? "true" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-focus",
                active ? "border-indigo-border bg-indigo-bg text-indigo-text" : "border-hairline text-muted hover:text-foreground",
              )}
            >
              {p.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex items-start gap-4">
        <section aria-label="Assessments" className="min-w-0 flex-1 overflow-x-auto rounded-md border border-hairline bg-card [&_td]:px-3 [&_th]:px-3">
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Module</TH>
                <TH>Assessment</TH>
                <TH>Deadline (UTC)</TH>
                <TH>Status</TH>
                <TH className={hide}>File</TH>
                <TH>Action</TH>
              </TR>
            </THead>
            <TBody>
              {list.data.length === 0 ? (
                <TR className="hover:bg-transparent">
                  <TD colSpan={6} className="py-12 text-center text-muted">
                    {q.search || q.status ? "No assessments match these filters." : "No assessments for your programme yet."}
                  </TD>
                </TR>
              ) : (
                list.data.map((a) => (
                  <TR key={a.id} selected={selected?.id === a.id}>
                    <TD className="whitespace-nowrap">
                      <span className="num">{a.module_code}</span>
                      <span className={cn("block text-xs text-muted", hide)}>{a.module_name}</span>
                    </TD>
                    <TD className="min-w-32 font-medium">{a.title}</TD>
                    <TD className="whitespace-nowrap">
                      <span className="num">{formatDateTime(a.deadline)}</span>
                      <span className="block text-xs text-muted">{dueLabel(a.deadline, now)}</span>
                    </TD>
                    <TD className="whitespace-nowrap">
                      {a.status === "ON_TIME" ? (
                        <Badge tone="emerald">Submitted On Time</Badge>
                      ) : a.status === "LATE" ? (
                        <Badge tone="rose">Submitted Late</Badge>
                      ) : a.is_open ? (
                        <Badge tone="amber">Not Submitted</Badge>
                      ) : (
                        <Badge tone="rose">Not Submitted</Badge>
                      )}
                    </TD>
                    <TD className={hide}>
                      {a.submission ? (
                        <a
                          href={`/api/submissions/${a.submission.id}/download`}
                          className="inline-flex items-center gap-1.5 text-[13px] underline-offset-4 hover:underline focus-visible:underline"
                          aria-label={`Download ${a.submission.file_name}`}
                        >
                          <Download className="size-3.5" aria-hidden />
                          <span className="max-w-40 truncate">{a.submission.file_name}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </TD>
                    <TD className="whitespace-nowrap">
                      {a.can_submit ? (
                        <Link
                          href={buildHref(PATH, listParams, { drawer: "submit", id: a.id })}
                          aria-label={`${a.submission ? "Resubmit" : "Upload"} ${a.title}`}
                          className="rounded-md border border-hairline px-2.5 py-1.5 text-xs transition-colors hover:bg-subtle focus-visible:ring-2 focus-visible:ring-focus"
                        >
                          {a.submission ? "Resubmit" : a.is_open ? "Upload" : "Submit Late"}
                        </Link>
                      ) : (
                        <span className="text-xs text-muted">{a.submission ? "Final" : "—"}</span>
                      )}
                    </TD>
                  </TR>
                ))
              )}
            </TBody>
          </Table>
          <PaginationControls pathname={PATH} params={listParams} meta={list.meta} />
        </section>

        {selected ? (
          <SubmitDrawer assessment={selected} closeHref={closeHref} returnTo={returnTo} maxBytes={maxFileBytes(process.env.MAX_FILE_SIZE_MB)} now={now} />
        ) : null}
      </div>
    </main>
  );
}
