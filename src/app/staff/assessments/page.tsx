import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Info, Plus } from "lucide-react";
import { AssessmentsFilters } from "@/features/assessments/components/assessments-filters";
import { CreateAssessmentDrawer, EditAssessmentDrawer, SubmissionsDrawer } from "@/features/assessments/components/assessment-drawers";
import { getAssessment, getSubmissionsView, listAssessments } from "@/features/assessments/queries";
import { assessmentsQuerySchema } from "@/features/assessments/schema";
import { listOpenProgrammes } from "@/features/auth/queries";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { firstValues } from "@/shared/lib/pagination";
import { requireStaff } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { formatDateTime } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Assessments & Submissions" };

const PATH = "/staff/assessments";

export default async function AssessmentsPage({ searchParams }: PageProps<"/staff/assessments">) {
  await requireStaff(); // every page guards itself; the layout is only a shell

  const q = assessmentsQuerySchema.parse(firstValues(await searchParams));
  const wantsRecord = (q.drawer === "view" || q.drawer === "edit") && q.id;

  const [list, programmes, selected] = await Promise.all([
    listAssessments(q),
    listOpenProgrammes(),
    wantsRecord ? getAssessment(q.id!) : Promise.resolve(null),
  ]);
  const view = selected && q.drawer === "view" ? await getSubmissionsView(selected, q) : null;

  const listParams: Record<string, string | undefined> = {
    search: q.search,
    programme_id: q.programme_id,
    status: q.status,
    page: q.page > 1 ? String(q.page) : undefined,
    limit: q.limit !== 10 ? String(q.limit) : undefined,
  };
  const closeHref = buildHref(PATH, listParams);
  const hide = q.drawer ? "hidden" : "";

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold tracking-tight">Assessments &amp; Submissions</h1>
          <p className="text-[13px] text-muted">Create assessments and review what students have submitted.</p>
        </div>
        <Button asChild>
          <Link href={buildHref(PATH, listParams, { drawer: "create", id: undefined })}>
            <Plus className="size-4" aria-hidden />
            Create Assessment
          </Link>
        </Button>
      </header>

      {q.notice === "created" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Assessment created.</span>
        </Alert>
      ) : null}
      {q.notice === "updated" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Assessment updated.</span>
        </Alert>
      ) : null}

      <AssessmentsFilters action={PATH} search={q.search} programme_id={q.programme_id} status={q.status} programmes={programmes} />

      {q.drawer && q.id && !selected && q.drawer !== "create" ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>That assessment could not be found.</span>
        </Alert>
      ) : null}

      <div className="flex items-start gap-4">
        <section aria-label="Assessments" className="min-w-0 flex-1 overflow-x-auto rounded-md border border-hairline bg-card [&_td]:px-3 [&_th]:px-3">
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Module</TH>
                <TH>Assessment Title</TH>
                <TH className={hide}>Prog.</TH>
                <TH>Deadline</TH>
                <TH className="text-right">Subm.</TH>
                <TH>Late</TH>
              </TR>
            </THead>
            <TBody>
              {list.data.length === 0 ? (
                <TR className="hover:bg-transparent">
                  <TD colSpan={6} className="py-12 text-center text-muted">
                    {q.search || q.programme_id || q.status ? "No assessments match these filters." : "No assessments yet. Create one to get started."}
                  </TD>
                </TR>
              ) : (
                list.data.map((a) => (
                  <TR key={a.id} selected={selected?.id === a.id}>
                    <TD className="num whitespace-nowrap">{a.module.split(" - ")[0]}</TD>
                    <TD className="min-w-40 font-medium">
                      <Link
                        href={buildHref(PATH, listParams, { drawer: "view", id: a.id })}
                        aria-label={`View submissions for ${a.title}`}
                        className="underline-offset-4 hover:underline focus-visible:underline"
                      >
                        {a.title}
                      </Link>
                    </TD>
                    <TD className={`num whitespace-nowrap ${hide}`}>{a.programme_code}</TD>
                    <TD className="whitespace-nowrap">
                      <span className="num text-muted">{formatDateTime(a.deadline)}</span>
                      {a.status === "PAST_DEADLINE" ? <span className="ml-1.5 text-xs text-faint">closed</span> : null}
                    </TD>
                    <TD className="num whitespace-nowrap text-right">{a.submitted}</TD>
                    <TD>{a.late > 0 ? <Badge tone="rose">{a.late} Late</Badge> : <span className="num text-xs text-muted">0 Late</span>}</TD>
                  </TR>
                ))
              )}
            </TBody>
          </Table>
          <PaginationControls pathname={PATH} params={listParams} meta={list.meta} />
        </section>

        {q.drawer === "create" ? (
          <CreateAssessmentDrawer programmes={programmes} closeHref={closeHref} />
        ) : selected && q.drawer === "edit" ? (
          <EditAssessmentDrawer assessment={selected} programmes={programmes} viewHref={buildHref(PATH, listParams, { drawer: "view", id: selected.id })} />
        ) : selected && view ? (
          <SubmissionsDrawer assessment={selected} view={view} listParams={listParams} closeHref={closeHref} filter={q.filter} sq={q.sq} />
        ) : null}
      </div>
    </main>
  );
}
