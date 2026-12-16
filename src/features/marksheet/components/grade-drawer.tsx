import { Badge } from "@/shared/components/ui/badge";
import { Drawer } from "@/shared/components/ui/drawer";
import { fromMinor } from "@/shared/lib/money";
import { formatCurrency } from "@/shared/lib/utils";
import { CLASSIFICATION_LABEL, resultStatus } from "../domain";
import type { MarksheetRow } from "../queries";
import { GradeForm } from "./grade-form";

export function GradeDrawer({
  row,
  assessmentId,
  position,
  closeHref,
  returnTo,
  nextId,
}: {
  row: MarksheetRow;
  assessmentId: string;
  /** "3 of 42" within the whole marksheet, when known. */
  position?: string;
  closeHref: string;
  returnTo: string;
  nextId?: string;
}) {
  const status = resultStatus(row.grade);
  return (
    <Drawer
      key={`grade-${row.student_ref_id}`}
      title="Grade & Result Control"
      closeHref={closeHref}
      badge={
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <span>
            {row.full_name} (<span className="num">{row.student_id}</span>)
            {position ? <> · Student {position}</> : null}
          </span>
          {status === "PUBLISHED" ? <Badge tone="emerald">Published</Badge> : status === "WITHHELD" ? <Badge tone="amber">Withheld</Badge> : <Badge>Not graded</Badge>}
          {row.grade ? <Badge tone="neutral">{CLASSIFICATION_LABEL[row.grade.classification]}</Badge> : null}
        </div>
      }
    >
      <GradeForm
        assessment_id={assessmentId}
        student_ref_id={row.student_ref_id}
        returnTo={returnTo}
        nextId={nextId}
        feeHoldLabel={row.fee_hold !== null ? formatCurrency(fromMinor(row.fee_hold)) : undefined}
        cancelHref={closeHref}
        defaults={{
          score: row.grade ? String(row.grade.score) : "",
          visibility: row.grade?.is_published ? "published" : "withheld",
          withhold_reason: row.grade?.withhold_reason ?? "",
        }}
      />
    </Drawer>
  );
}
