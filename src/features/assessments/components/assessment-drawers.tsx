import Link from "next/link";
import { Download, Search } from "lucide-react";
import type { ProgrammeOption } from "@/features/auth/queries";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Drawer } from "@/shared/components/ui/drawer";
import { Input } from "@/shared/components/ui/input";
import { buildHref } from "@/shared/lib/url";
import { cn, formatDateTime } from "@/shared/lib/utils";
import { toDeadlineInput } from "../domain";
import type { AssessmentDetail, SubmissionsView } from "../queries";
import type { SubmissionFilter } from "../schema";
import { AssessmentForm } from "./assessment-form";

const PATH = "/staff/assessments";

export function CreateAssessmentDrawer({ programmes, closeHref }: { programmes: ProgrammeOption[]; closeHref: string }) {
  return (
    <Drawer key="create" title="Create Assessment" closeHref={closeHref}>
      <AssessmentForm mode="create" programmes={programmes} defaults={{ title: "", module: "", programme_id: "", deadline: "" }} cancelHref={closeHref} />
    </Drawer>
  );
}

export function EditAssessmentDrawer({
  assessment,
  programmes,
  viewHref,
}: {
  assessment: AssessmentDetail;
  programmes: ProgrammeOption[];
  viewHref: string;
}) {
  return (
    <Drawer key={`edit-${assessment.id}`} title="Edit Assessment" closeHref={viewHref}>
      <AssessmentForm
        mode="edit"
        programmes={programmes}
        programmeLocked={assessment.programme_locked}
        cancelHref={viewHref}
        defaults={{
          id: assessment.id,
          title: assessment.title,
          module: assessment.module,
          programme_id: assessment.programme.id,
          deadline: toDeadlineInput(assessment.deadline),
        }}
      />
    </Drawer>
  );
}

const PILLS: { key: SubmissionFilter; label: string; count: keyof SubmissionsView["counts"] }[] = [
  { key: "all", label: "All", count: "submitted" },
  { key: "ontime", label: "On Time", count: "ontime" },
  { key: "late", label: "Late Only", count: "late" },
  { key: "missing", label: "Missing", count: "missing" },
];

export function SubmissionsDrawer({
  assessment,
  view,
  listParams,
  closeHref,
  filter,
  sq,
}: {
  assessment: AssessmentDetail;
  view: SubmissionsView;
  listParams: Record<string, string | undefined>;
  closeHref: string;
  filter: SubmissionFilter;
  sq?: string;
}) {
  const here = { ...listParams, drawer: "view", id: assessment.id };
  const link = (over: Record<string, string | number | undefined>) => buildHref(PATH, here, { sq, filter: filter === "all" ? undefined : filter, ...over });
  const { rows, counts } = view;
  const pages = Math.max(1, Math.ceil(rows.meta.total_count / rows.meta.limit));

  return (
    <Drawer
      key={`view-${assessment.id}`}
      title={`Submissions — ${assessment.title}`}
      closeHref={closeHref}
      badge={
        <span className="text-xs text-muted">
          <span className="num">{assessment.module}</span> · Deadline <span className="num">{formatDateTime(assessment.deadline)}</span> UTC ·{" "}
          {counts.submitted} submitted ({counts.late} Late)
        </span>
      }
      footer={
        <Button asChild variant="secondary" className="w-full">
          <Link href={buildHref(PATH, listParams, { drawer: "edit", id: assessment.id })}>Edit Assessment</Link>
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <nav aria-label="Submission filter" className="flex flex-wrap gap-1.5">
          {PILLS.map((p) => {
            const active = filter === p.key;
            return (
              <Link
                key={p.key}
                href={link({ filter: p.key === "all" ? undefined : p.key, spage: undefined })}
                aria-pressed={active}
                className={cn(
                  "rounded-sm border px-2 py-1 text-xs transition-colors",
                  active ? "border-indigo-border bg-indigo-bg text-indigo-text" : "border-hairline text-muted hover:text-foreground",
                )}
              >
                {p.label} <span className="num">({counts[p.count]})</span>
              </Link>
            );
          })}
        </nav>

        <form action={PATH} method="get" role="search" aria-label="Search submissions" className="relative">
          {Object.entries(here).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
          {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
          <label>
            <span className="sr-only">Search student name or Student ID</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input type="search" name="sq" defaultValue={sq} placeholder="Student name or SMS ID" className="pl-9" />
          </label>
        </form>

        {rows.data.length === 0 ? (
          <p className="rounded-md border border-hairline bg-card px-3.5 py-6 text-center text-[13px] text-muted">
            {sq ? "No students match this search." : filter === "missing" ? "Everyone expected has submitted." : "No submissions yet."}
          </p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Submissions">
            {rows.data.map((r) => (
              <li key={r.student_ref_id} className="rounded-md border border-hairline bg-card px-3.5 py-2.5 text-[13px]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium">{r.full_name}</span>
                    <span className="num text-xs text-muted">{r.student_id}</span>
                  </div>
                  {r.submission ? (
                    r.submission.is_late ? (
                      <Badge tone="rose">LATE · {r.submission.late_by}</Badge>
                    ) : (
                      <Badge tone="emerald">On time</Badge>
                    )
                  ) : (
                    <Badge tone="amber">Missing</Badge>
                  )}
                </div>
                {r.submission ? (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="num truncate">
                      {r.submission.file_name} · {formatDateTime(r.submission.submitted_at)}
                    </span>
                    <a
                      href={`/api/submissions/${r.submission.id}/download`}
                      aria-label={`Download ${r.submission.file_name}`}
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-sm border border-hairline text-foreground hover:bg-subtle"
                    >
                      <Download className="size-3.5" aria-hidden />
                    </a>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {pages > 1 ? (
          <nav aria-label="Submissions pagination" className="flex items-center justify-between text-xs text-muted">
            <span className="num">
              Page {rows.meta.page} of {pages}
            </span>
            <span className="flex gap-2">
              {rows.meta.page > 1 ? (
                <Link href={link({ spage: rows.meta.page - 1 === 1 ? undefined : rows.meta.page - 1 })} className="underline-offset-4 hover:underline">
                  Previous
                </Link>
              ) : null}
              {rows.meta.page < pages ? (
                <Link href={link({ spage: rows.meta.page + 1 })} className="underline-offset-4 hover:underline">
                  Next
                </Link>
              ) : null}
            </span>
          </nav>
        ) : null}
      </div>
    </Drawer>
  );
}
