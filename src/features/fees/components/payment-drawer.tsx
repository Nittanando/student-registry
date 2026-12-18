import { Ban } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Drawer } from "@/shared/components/ui/drawer";
import { Textarea } from "@/shared/components/ui/input";
import { SubmitButton } from "@/shared/components/ui/submit-button";
import { fromMinor } from "@/shared/lib/money";
import { formatCurrency, formatDate, formatDateTime } from "@/shared/lib/utils";
import { voidPaymentAction } from "../actions";
import { VOID_REASON_MAX } from "../domain";
import type { PaymentDrawerData } from "../queries";
import { PaymentForm } from "./payment-form";

const money = (minor: number) => formatCurrency(fromMinor(minor));

export function PaymentDrawer({
  data,
  closeHref,
  returnTo,
}: {
  data: PaymentDrawerData;
  closeHref: string;
  returnTo: string;
}) {
  const { fees } = data;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Drawer
      key={data.student_ref_id}
      title="Record Fee Payment"
      closeHref={closeHref}
      badge={
        <span className="text-[13px] text-muted">
          {data.full_name} (<span className="num">{data.student_id}</span>)
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="rounded-md border border-hairline bg-card px-3.5 py-2.5 text-[13px] text-muted">
          Total: <strong className="num font-medium text-foreground">{money(fees.billed)}</strong> · Paid:{" "}
          <strong className="num font-medium text-foreground">{money(fees.paid)}</strong> · Remaining:{" "}
          <strong className="num font-medium text-foreground">{money(fees.outstanding)}</strong>
          {fees.is_overdue ? (
            <>
              {" "}
              <Badge tone="rose">Overdue</Badge>
            </>
          ) : null}
          <span className="mt-1 block text-xs">Due {formatDate(data.due_date)}</span>
        </p>

        <PaymentForm
          student_ref_id={data.student_ref_id}
          remaining={fromMinor(fees.outstanding)}
          remainingLabel={money(fees.outstanding)}
          today={today}
          returnTo={returnTo}
          cancelHref={closeHref}
        />

        <section aria-label="Payment ledger" className="flex flex-col gap-2 border-t border-hairline pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-faint">Ledger</h3>
          {data.payments.length === 0 ? (
            <p className="text-[13px] text-muted">No payments recorded yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.payments.map((p) => (
                <li key={p.id} className="rounded-md border border-hairline bg-card px-3.5 py-2.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className={p.is_active ? "num font-medium" : "num font-medium text-muted line-through"}>
                      {formatCurrency(p.amount)}
                    </span>
                    {p.is_active ? <Badge tone="emerald">Active</Badge> : <Badge tone="rose">Voided</Badge>}
                  </div>
                  <p className="num mt-0.5 text-xs text-muted">
                    {p.reference_number} · {formatDate(p.payment_date)}
                  </p>
                  {!p.is_active ? (
                    <p className="mt-1.5 flex gap-1.5 text-xs text-rose-text">
                      <Ban className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span>
                        {p.void_reason}
                        {p.voided_at ? <span className="text-muted"> · {formatDateTime(p.voided_at)}</span> : null}
                      </span>
                    </p>
                  ) : (
                    <details className="mt-1.5">
                      <summary className="cursor-pointer text-xs text-muted hover:text-foreground">Void payment</summary>
                      <form action={voidPaymentAction} className="mt-2 flex flex-col gap-2">
                        <input type="hidden" name="payment_id" value={p.id} />
                        <input type="hidden" name="student_ref_id" value={data.student_ref_id} />
                        <input type="hidden" name="return_to" value={returnTo} />
                        <label className="flex flex-col gap-1">
                          <span className="text-xs font-medium">Reason (required)</span>
                          <Textarea name="void_reason" rows={2} required minLength={3} maxLength={VOID_REASON_MAX} placeholder="e.g. Entered against the wrong student" />
                        </label>
                        <SubmitButton variant="danger" size="sm" pendingText="Voiding…">
                          Confirm void
                        </SubmitButton>
                      </form>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}
