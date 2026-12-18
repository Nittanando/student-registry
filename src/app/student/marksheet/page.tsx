import type { Metadata } from "next";
import { Info } from "lucide-react";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { CLASSIFICATIONS, CLASSIFICATION_LABEL } from "@/features/marksheet/domain";
import { SearchForm } from "@/features/student-portal/components/search-form";
import { getMyMarksheet } from "@/features/student-portal/queries";
import { myMarksheetQuerySchema } from "@/features/student-portal/schema";
import { firstValues } from "@/shared/lib/pagination";
import { prisma } from "@/shared/lib/prisma";
import { requireStudent } from "@/shared/lib/session";
import { formatDate } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "My Marksheet" };

const PATH = "/student/marksheet";
const TONE = { DISTINCTION: "indigo", MERIT: "emerald", PASS: "amber", FAIL: "rose" } as const;

export default async function StudentMarksheetPage({ searchParams }: PageProps<"/student/marksheet">) {
  const { student } = await requireStudent();
  const q = myMarksheetQuerySchema.parse(firstValues(await searchParams));
  const [m, programme] = await Promise.all([
    getMyMarksheet(student.id, q), // published results of the signed-in student only
    prisma.programme.findUnique({ where: { id: student.programme_id }, select: { name: true } }),
  ]);
  const params = { search: q.search, classification: q.classification, limit: q.limit !== 10 ? String(q.limit) : undefined };

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold tracking-tight">Official Academic Marksheet</h1>
          <p className="text-[13px] text-muted">
            {student.full_name} · <span className="num">{student.student_id}</span> · {programme?.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" aria-label="Academic summary">
          <Badge>
            Published Modules: <span className="num">{m.published_count}</span>
          </Badge>
          <Badge>
            Cumulative Average: <span className="num">{m.average === null ? "—" : `${m.average}%`}</span>
          </Badge>
          {m.standing ? <Badge tone={TONE[m.standing]}>Overall Standing: {CLASSIFICATION_LABEL[m.standing]}</Badge> : null}
        </div>
      </header>

      {m.withheld_count > 0 ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            {m.withheld_count} assessment {m.withheld_count === 1 ? "result is" : "results are"} currently withheld by Registry. Contact the Registry Office if you have an unresolved fee hold.
          </p>
        </Alert>
      ) : null}

      <SearchForm
        action={PATH}
        label="Marksheet filters"
        placeholder="Search module or assessment title"
        search={q.search}
        selects={[
          {
            name: "classification",
            label: "Filter by classification",
            value: q.classification,
            options: [{ value: "", label: "All classifications" }, ...CLASSIFICATIONS.map((c) => ({ value: c, label: CLASSIFICATION_LABEL[c] }))],
          },
        ]}
      />

      <section aria-label="Published results" className="overflow-x-auto rounded-md border border-hairline bg-card">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>Module Code</TH>
              <TH>Module Name</TH>
              <TH>Assessment Title</TH>
              <TH className="text-right">Numeric Grade</TH>
              <TH>Classification</TH>
              <TH>Last Updated</TH>
            </TR>
          </THead>
          <TBody>
            {m.rows.data.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={6} className="py-12 text-center text-muted">
                  {q.search || q.classification ? "No results match these filters." : "No published results yet."}
                </TD>
              </TR>
            ) : (
              m.rows.data.map((r) => (
                <TR key={r.id}>
                  <TD className="num whitespace-nowrap">{r.module_code}</TD>
                  <TD>{r.module_name}</TD>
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
        <PaginationControls pathname={PATH} params={params} meta={m.rows.meta} />
      </section>
      <p className="flex items-center gap-2 text-xs text-muted">
        <Info className="size-3.5" aria-hidden />
        Unpublished or withheld grades remain hidden until released by Registry.
      </p>
    </main>
  );
}
