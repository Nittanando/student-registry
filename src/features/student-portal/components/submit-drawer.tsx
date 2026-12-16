import { Clock, FileText } from "lucide-react";
import { Alert } from "@/shared/components/ui/alert";
import { Drawer } from "@/shared/components/ui/drawer";
import { formatDateTime } from "@/shared/lib/utils";
import { dueLabel } from "../domain";
import type { MyAssessment } from "../queries";
import { SubmitForm } from "./submit-form";

export function SubmitDrawer({
  assessment,
  closeHref,
  returnTo,
  maxBytes,
  now,
}: {
  assessment: MyAssessment;
  closeHref: string;
  returnTo: string;
  maxBytes: number;
  now: Date;
}) {
  const a = assessment;
  return (
    <Drawer
      key={`submit-${a.id}`}
      title="Submit Assessment Work"
      closeHref={closeHref}
      badge={
        <span className="text-[13px] text-muted">
          <span className="num">{a.module_code}</span> — {a.title}
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-2.5 rounded-md border border-hairline bg-surface px-3.5 py-3 text-[13px]">
          <Clock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
          <p>
            Deadline: <span className="num">{formatDateTime(a.deadline)}</span> UTC ({dueLabel(a.deadline, now)}
            {a.is_open ? " · Resubmissions permitted before the deadline" : ""})
          </p>
        </div>

        {a.submission ? (
          <div className="flex items-start gap-2.5 rounded-md border border-hairline bg-surface px-3.5 py-3 text-[13px]">
            <FileText className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
            <p>
              Current file: <span className="font-medium">{a.submission.file_name}</span>
              {a.can_submit ? " — will be replaced upon upload" : ""}
            </p>
          </div>
        ) : null}

        {a.can_submit ? (
          <SubmitForm assessment_id={a.id} returnTo={returnTo} cancelHref={closeHref} maxBytes={maxBytes} isReplace={a.submission !== null} isLate={!a.is_open && a.submission === null} />
        ) : (
          <Alert tone="warning">
            <span>
              {a.submission && !a.is_open
                ? "The deadline has passed, so your submission is final."
                : "Only enrolled students can submit work."}
            </span>
          </Alert>
        )}
      </div>
    </Drawer>
  );
}
