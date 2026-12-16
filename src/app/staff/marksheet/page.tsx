import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Info, Send } from "lucide-react";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { SubmitButton } from "@/shared/components/ui/submit-button";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { firstValues } from "@/shared/lib/pagination";
import { requireStaff } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { bulkPublishAction } from "@/features/marksheet/actions";
import { GradeDrawer } from "@/features/marksheet/components/grade-drawer";
import { MarksheetFilters } from "@/features/marksheet/components/marksheet-filters";
import { CLASSIFICATION_LABEL, resultStatus } from "@/features/marksheet/domain";
import { getAssessmentForMarksheet, getGradeRow, getMarksheet, listAssessmentOptions } from "@/features/marksheet/queries";
import { marksheetQuerySchema } from "@/features/marksheet/schema";

export const metadata: Metadata = { title: "Marksheet & Grades" };

const PATH = "/staff/marksheet";
const TONE = { DISTINCTION: "indigo", MERIT: "emerald", PASS: "amber", FAIL: "rose" } as const;

export default async function MarksheetPage({ searchParams }: PageProps<"/staff/marksheet">) {
  await requireStaff(); // every page guards itself; the layout is only a shell

  const q = marksheetQuerySchema.parse(firstValues(await searchParams));
  const options = await listAssessmentOptions(q.programme_id);
  const assessmentId = options.find((o) => o.id === q.assessment_id)?.id ?? options[0]?.id;
  const assessment = assessmentId ? await getAssessmentForMarksheet(assessmentId) : null;

  if (!assessment) {
    return (
      <main className="flex flex-col gap-5 p-4 lg:p-6">
        <h1 className="text-lg font-semibold tracking-tight">Marksheet &amp; Grades</h1>
        <p className="rounded-md border border-hairline bg-card px-4 py-12 text-center text-[13px] text-muted">
          No assessments yet. Create one on the Assessments page, then grade it here.
        </p>
      </main>
    );
  }

  const [{ rows, summary }, selected] = await Promise.all([
    getMarksheet(assessment, q),
    q.drawer === "grade" && q.id ? getGradeRow(assessment, q.id) : Promise.resolve(null),
  ]);

  const listParams: Record<string, string | undefined> = {
    assessment_id: assessment.id,
    programme_id: q.programme_id,
    search: q.search,
    classification: q.classification,
    is_published: q.is_published,
    fee_hold: q.fee_hold ? "1" : undefined,
    page: q.page > 1 ? String(q.page) : undefined,
    limit: q.limit !== 10 ? String(q.limit) : undefined,
  };
  const closeHref = buildHref(PATH, listParams);
  const returnTo = buildHref(PATH, listParams, { drawer: "grade", id: selected?.student_ref_id });
  const hide = q.drawer ? "hidden" : "";

  // "Save & Next Student" continues down the list that is on screen.
  const idx = selected ? rows.data.findIndex((r) => r.student_ref_id === selected.student_ref_id) : -1;
  const nextId = idx >= 0 ? rows.data[idx + 1]?.student_ref_id : undefined;
  const position = idx >= 0 ? `${(rows.meta.page - 1) * rows.meta.limit + idx + 1} of ${rows.meta.total_count}` : undefined;

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold tracking-tight">Marksheet &amp; Grades</h1>
          <p className="text-[13px] text-muted">
            <span className="num">{assessment.module}</span> · {assessment.title} · <span className="num">{assessment.programme.code}</span>
          </p>
        </div>
        <form action={bulkPublishAction}>
          <input type="hidden" name="assessment_id" value={assessment.id} />
          <input type="hidden" name="return_to" value={closeHref} />
          <SubmitButton variant="secondary" disabled={summary.eligible === 0} pendingText="Publishing…">
            <Send className="size-4" aria-hidden />
            Bulk Publish Eligible <span className="num">({summary.eligible})</span>
          </SubmitButton>
        </form>
      </header>

      {q.notice === "saved" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Grade saved.</span>
        </Alert>
      ) : null}
      {q.notice === "bulk" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {q.n ?? 0} {q.n === 1 ? "result" : "results"} published. Fee-hold students and results withheld with a reason were skipped.
          </span>
        </Alert>
      ) : null}
      {q.notice === "not_found" || (q.drawer === "grade" && q.id && !selected) ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>That student or assessment could not be found.</span>
        </Alert>
      ) : null}

      <p className="num text-xs text-muted" aria-label="Marksheet summary">
        {summary.graded} graded · {summary.published} published · {summary.withheld} withheld · {summary.fee_holds} with a fee hold
      </p>

      <MarksheetFilters
        action={PATH}
        assessments={options}
        assessment_id={assessment.id}
        search={q.search}
        classification={q.classification}
        is_published={q.is_published}
        fee_hold={q.fee_hold}
      />

      <div className="flex items-start gap-4">
        <section aria-label="Student marksheet" className="min-w-0 flex-1 overflow-x-auto rounded-md border border-hairline bg-card [&_td]:px-3 [&_th]:px-3">
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Student ID</TH>
                <TH>Student</TH>
                <TH className={hide}>Subm.</TH>
                <TH className="text-right">Grade</TH>
                <TH>Class.</TH>
                <TH>Result Status</TH>
              </TR>
            </THead>
            <TBody>
              {rows.data.length === 0 ? (
                <TR className="hover:bg-transparent">
                  <TD colSpan={6} className="py-12 text-center text-muted">
                    {q.search || q.classification || q.is_published || q.fee_hold ? "No students match these filters." : "No students to grade for this assessment."}
                  </TD>
                </TR>
              ) : (
                rows.data.map((r) => {
                  const status = resultStatus(r.grade);
                  return (
                    <TR key={r.student_ref_id} selected={selected?.student_ref_id === r.student_ref_id}>
                      <TD className="num whitespace-nowrap">{r.student_id}</TD>
                      <TD className="min-w-36 font-medium">
                        <Link
                          href={buildHref(PATH, listParams, { drawer: "grade", id: r.student_ref_id })}
                          aria-label={`Grade ${r.full_name}`}
                          className="underline-offset-4 hover:underline focus-visible:underline"
                        >
                          {r.full_name}
                        </Link>
                      </TD>
                      <TD className={hide}>
                        {r.submission === "LATE" ? <Badge tone="rose">LATE</Badge> : r.submission === "ON_TIME" ? <Badge tone="neutral">On Time</Badge> : <Badge tone="amber">Missing</Badge>}
                      </TD>
                      <TD className="num whitespace-nowrap text-right">{r.grade ? r.grade.score : "—"}</TD>
                      <TD>{r.grade ? <Badge tone={TONE[r.grade.classification]}>{CLASSIFICATION_LABEL[r.grade.classification]}</Badge> : <span className="text-xs text-muted">—</span>}</TD>
                      <TD className="whitespace-nowrap">
                        {status === "PUBLISHED" ? (
                          <Badge tone="emerald">Published</Badge>
                        ) : status === "WITHHELD" ? (
                          <Badge tone="amber">Withheld{r.fee_hold !== null ? " · Fee Hold" : ""}</Badge>
                        ) : (
                          <span className="text-xs text-muted">Not graded{r.fee_hold !== null ? " · Fee Hold" : ""}</span>
                        )}
                      </TD>
                    </TR>
                  );
                })
              )}
            </TBody>
          </Table>
          <PaginationControls pathname={PATH} params={listParams} meta={rows.meta} />
        </section>

        {selected ? (
          <GradeDrawer row={selected} assessmentId={assessment.id} position={position} closeHref={closeHref} returnTo={returnTo} nextId={nextId} />
        ) : null}
      </div>
    </main>
  );
}
