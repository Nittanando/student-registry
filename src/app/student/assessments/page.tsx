import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { SearchForm } from "@/features/student-portal/components/search-form";
import { dueLabel } from "@/features/student-portal/domain";
import { getMyAssessments } from "@/features/student-portal/queries";
import { myAssessmentsQuerySchema } from "@/features/student-portal/schema";
import { firstValues } from "@/shared/lib/pagination";
import { requireStudent } from "@/shared/lib/session";
import { formatDateTime } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Assessments" };

const PATH = "/student/assessments";

export default async function StudentAssessmentsPage({ searchParams }: PageProps<"/student/assessments">) {
  const { student } = await requireStudent();
  const q = myAssessmentsQuerySchema.parse(firstValues(await searchParams));
  const now = new Date();
  const list = await getMyAssessments(student, q, now); // own programme and own submissions only
  const params = { search: q.search, status: q.status, limit: q.limit !== 10 ? String(q.limit) : undefined };

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-tight">Assessments</h1>

      <SearchForm
        action={PATH}
        label="Assessment filters"
        placeholder="Search module or assessment title"
        search={q.search}
        selects={[
          {
            name: "status",
            label: "Filter by status",
            value: q.status,
            options: [
              { value: "", label: "All" },
              { value: "OPEN", label: "Open" },
              { value: "PAST_DEADLINE", label: "Past deadline" },
            ],
          },
        ]}
      />

      <section aria-label="Assessments" className="overflow-x-auto rounded-md border border-hairline bg-card">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>Module</TH>
              <TH>Assessment</TH>
              <TH>Deadline (UTC)</TH>
              <TH>Status</TH>
              <TH>My Submission</TH>
            </TR>
          </THead>
          <TBody>
            {list.data.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={5} className="py-12 text-center text-muted">
                  {q.search || q.status ? "No assessments match these filters." : "No assessments for your programme yet."}
                </TD>
              </TR>
            ) : (
              list.data.map((a) => (
                <TR key={a.id}>
                  <TD className="whitespace-nowrap">
                    <span className="num">{a.module_code}</span>
                    <span className="block text-xs text-muted">{a.module_name}</span>
                  </TD>
                  <TD className="font-medium">{a.title}</TD>
                  <TD className="whitespace-nowrap">
                    <span className="num">{formatDateTime(a.deadline)}</span>
                    <span className="block text-xs text-muted">{dueLabel(a.deadline, now)}</span>
                  </TD>
                  <TD>{a.is_open ? <Badge tone="emerald">Open</Badge> : <Badge>Closed</Badge>}</TD>
                  <TD>
                    {a.submission ? (
                      <div className="flex flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2">
                          {a.status === "LATE" ? <Badge tone="rose">LATE</Badge> : <Badge tone="emerald">On Time</Badge>}
                          <span className="num text-xs text-muted">{formatDateTime(a.submission.submitted_at)}</span>
                        </span>
                        <a
                          href={`/api/submissions/${a.submission.id}/download`}
                          className="inline-flex items-center gap-1.5 text-[13px] underline-offset-4 hover:underline focus-visible:underline"
                          aria-label={`Download ${a.submission.file_name}`}
                        >
                          <Download className="size-3.5" aria-hidden />
                          <span className="max-w-48 truncate">{a.submission.file_name}</span>
                        </a>
                      </div>
                    ) : (
                      <span className="text-xs text-muted">{a.is_open ? "Not submitted" : "No submission"}</span>
                    )}
                  </TD>
                </TR>
              ))
            )}
          </TBody>
        </Table>
        <PaginationControls pathname={PATH} params={params} meta={list.meta} />
      </section>
    </main>
  );
}
