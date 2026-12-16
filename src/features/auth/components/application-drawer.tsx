import { Sparkles } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Drawer } from "@/shared/components/ui/drawer";
import { SubmitButton } from "@/shared/components/ui/submit-button";
import { Textarea } from "@/shared/components/ui/input";
import { formatCurrency, formatDate } from "@/shared/lib/utils";
import { approveApplicationAction, rejectApplicationAction } from "../approvals-actions";
import type { ApplicationDetail } from "../approvals-queries";
import { academicYearLabel } from "../domain";
import { REJECTION_REASON_MAX } from "../schema";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/** Review inspector for one applicant (server component; the panel chrome is client-side). */
export function ApplicationDrawer({
  application,
  closeHref,
  returnTo,
}: {
  application: ApplicationDetail;
  closeHref: string;
  returnTo: string;
}) {
  const isPending = application.account_status === "PENDING";

  return (
    <Drawer
      key={application.user_id}
      title="Review Student Registration"
      closeHref={closeHref}
      badge={
        isPending ? (
          <Badge tone="amber" dot>
            Pending Verification
          </Badge>
        ) : (
          <Badge tone="rose" dot>
            Rejected
          </Badge>
        )
      }
      footer={
        <div className="flex gap-2">
          {isPending ? (
            <SubmitButton form="review-form" formAction={rejectApplicationAction} variant="danger" className="flex-1" pendingText="Working…">
              Reject
            </SubmitButton>
          ) : null}
          <SubmitButton form="review-form" formAction={approveApplicationAction} className="flex-[2]" pendingText="Working…">
            {isPending ? "Approve & Enrol Student" : "Re-approve & Enrol Student"}
          </SubmitButton>
        </div>
      }
    >
      <form id="review-form" className="flex flex-col gap-4">
        <input type="hidden" name="user_id" value={application.user_id} />
        <input type="hidden" name="return_to" value={returnTo} />

        <dl className="divide-y divide-hairline rounded-md border border-hairline bg-card px-4 py-3">
          <Row label="Name">{application.full_name}</Row>
          <Row label="Email">
            <span className="num break-all text-[13px]">{application.email}</span>
          </Row>
          <Row label="DOB">
            <span className="num">{formatDate(application.date_of_birth)}</span>
          </Row>
          <Row label="Academic Year">
            <span className="num">{academicYearLabel(application.academic_year)}</span>
          </Row>
          <Row label="Programme">
            {application.programme.name}{" "}
            <span className="num text-muted">— {formatCurrency(application.programme.tuition_fee)}</span>
          </Row>
        </dl>

        <div className="flex gap-2.5 rounded-md border border-dashed border-hairline-strong bg-surface px-3.5 py-3 text-[13px] text-muted">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
          <p>
            Upon approval, the system will assign ID{" "}
            <span className="num text-foreground">{application.next_student_id}</span> and generate a{" "}
            <span className="num text-foreground">{formatCurrency(application.programme.tuition_fee)}</span>{" "}
            tuition fee account.
          </p>
        </div>

        {isPending ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">
              Rejection reason <span className="font-normal text-muted">(optional)</span>
            </span>
            <Textarea
              name="reason"
              rows={3}
              maxLength={REJECTION_REASON_MAX}
              placeholder="Internal note, shown to staff only"
            />
          </label>
        ) : (
          <div className="rounded-md border border-rose-border bg-rose-bg px-3.5 py-3 text-[13px] text-rose-text">
            <p className="text-xs font-medium">Rejection reason (staff only)</p>
            <p className="mt-1">{application.rejection_reason ?? "No reason recorded."}</p>
          </div>
        )}
      </form>
    </Drawer>
  );
}
