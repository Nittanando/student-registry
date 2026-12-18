import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { listOpenProgrammes } from "@/features/auth/queries";
import { FeesFilters } from "@/features/fees/components/fees-filters";
import { PaymentDrawer } from "@/features/fees/components/payment-drawer";
import { getLedgerSummary, getPaymentDrawer, listFeeAccounts } from "@/features/fees/queries";
import { feesQuerySchema } from "@/features/fees/schema";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { fromMinor } from "@/shared/lib/money";
import { firstValues } from "@/shared/lib/pagination";
import { requireStaff } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { cn, formatCurrency, formatDate } from "@/shared/lib/utils";

export const metadata: Metadata = { title: "Fees & Payments" };

const PATH = "/staff/fees";
const money = (minor: number) => formatCurrency(fromMinor(minor));

export default async function FeesPage({ searchParams }: PageProps<"/staff/fees">) {
  await requireStaff(); // every page guards itself; the layout is only a shell

  const q = feesQuerySchema.parse(firstValues(await searchParams));
  const [list, summary, programmes, selected] = await Promise.all([
    listFeeAccounts(q),
    getLedgerSummary(),
    listOpenProgrammes(),
    q.drawer === "pay" && q.id ? getPaymentDrawer(q.id) : Promise.resolve(null),
  ]);

  const status = q.overdue_only ? "OVERDUE" : (q.payment_status ?? "");
  const listParams: Record<string, string | undefined> = {
    search: q.search,
    programme_id: q.programme_id,
    payment_status: status || undefined,
    page: q.page > 1 ? String(q.page) : undefined,
    limit: q.limit !== 10 ? String(q.limit) : undefined,
  };
  const closeHref = buildHref(PATH, listParams);
  // With the drawer open the table is narrow, so low-value columns step aside.
  const hide = selected ? "hidden" : "";
  const returnTo = buildHref(PATH, listParams, { drawer: "pay", id: selected?.student_ref_id });

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight">Fees &amp; Payments</h1>
        <p className="text-[13px] text-muted">Programme fee ledger. Payments are append-only; corrections are voided with a reason.</p>
      </header>

      {q.notice === "paid" ? (
        <Alert tone="success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Payment recorded.</span>
        </Alert>
      ) : null}
      {q.notice === "voided" ? (
        <Alert tone="info">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Payment voided. The balance and overdue status have been recalculated.</span>
        </Alert>
      ) : null}
      {q.notice === "already_voided" ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>That payment was already voided.</span>
        </Alert>
      ) : null}
      {q.notice === "reason_required" ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>A reason of at least 3 characters is required to void a payment. Nothing was changed.</span>
        </Alert>
      ) : null}
      {q.notice === "not_found" ? (
        <Alert tone="warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>That fee account or payment could not be found.</span>
        </Alert>
      ) : null}

      <section aria-label="Fee ledger summary" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <article className="flex flex-col gap-1 rounded-md border border-hairline bg-card px-4 py-3">
          <span className="text-[11px] font-medium uppercase tracking-wide text-faint">Total Billed</span>
          <span className="num text-2xl font-semibold tracking-tight">{money(summary.billed)}</span>
        </article>
        <article className="flex flex-col gap-1 rounded-md border border-hairline bg-card px-4 py-3">
          <span className="text-[11px] font-medium uppercase tracking-wide text-faint">Total Collected</span>
          <span className="num text-2xl font-semibold tracking-tight text-emerald-text">{money(summary.collected)}</span>
        </article>
        <article className="flex flex-col gap-1 rounded-md border border-hairline bg-card px-4 py-3">
          <span className="text-[11px] font-medium uppercase tracking-wide text-faint">Overdue Balance</span>
          <span className="flex items-baseline gap-2">
            <span className={cn("num text-2xl font-semibold tracking-tight", summary.overdue_balance > 0 && "text-rose-text")}>
              {money(summary.overdue_balance)}
            </span>
            <span className="text-xs text-muted">
              ({summary.overdue_accounts} {summary.overdue_accounts === 1 ? "Account" : "Accounts"})
            </span>
          </span>
        </article>
      </section>

      <FeesFilters action={PATH} search={q.search} programme_id={q.programme_id} status={status} programmes={programmes} />

      <div className="flex items-start gap-4">
        <section aria-label="Student fee accounts" className="min-w-0 flex-1 overflow-x-auto rounded-md border border-hairline bg-card [&_td]:px-3 [&_th]:px-3">
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Student ID</TH>
                <TH>Student Name</TH>
                <TH className={hide}>Prog.</TH>
                <TH className={cn("text-right", hide)}>Total Fee</TH>
                <TH className="text-right">Paid</TH>
                <TH className="text-right">Outstanding</TH>
                <TH>Due</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {list.data.length === 0 ? (
                <TR className="hover:bg-transparent">
                  <TD colSpan={8} className="py-12 text-center text-muted">
                    {q.search || q.programme_id || status ? "No fee accounts match these filters." : "No fee accounts yet."}
                  </TD>
                </TR>
              ) : (
                list.data.map((r) => (
                  <TR key={r.student_ref_id} selected={selected?.student_ref_id === r.student_ref_id}>
                    <TD className="num whitespace-nowrap">{r.student_id}</TD>
                    <TD className="min-w-36 font-medium">
                      <Link
                        href={buildHref(PATH, listParams, { drawer: "pay", id: r.student_ref_id })}
                        aria-label={`Record payment for ${r.full_name}`}
                        title="Record payment"
                        className="underline-offset-4 hover:underline focus-visible:underline"
                      >
                        {r.full_name}
                      </Link>
                    </TD>
                    <TD className={cn("num whitespace-nowrap", hide)}>{r.programme_code}</TD>
                    <TD className={cn("num whitespace-nowrap text-right", hide)}>{money(r.fees.billed)}</TD>
                    <TD className="num whitespace-nowrap text-right">{money(r.fees.paid)}</TD>
                    <TD className={cn("num whitespace-nowrap text-right", r.fees.is_overdue && "text-rose-text")}>{money(r.fees.outstanding)}</TD>
                    <TD className="num whitespace-nowrap text-muted">{formatDate(r.due_date)}</TD>
                    <TD>
                      {r.fees.payment_status === "PAID" ? (
                        <Badge tone="emerald">Paid</Badge>
                      ) : r.fees.is_overdue ? (
                        <Badge tone="rose">
                          <AlertTriangle className="size-3" aria-hidden />
                          Overdue
                        </Badge>
                      ) : r.fees.payment_status === "PARTIAL" ? (
                        <Badge tone="amber">Partial</Badge>
                      ) : (
                        <Badge tone="neutral">Unpaid</Badge>
                      )}
                    </TD>
                  </TR>
                ))
              )}
            </TBody>
          </Table>
          <PaginationControls pathname={PATH} params={listParams} meta={list.meta} />
        </section>

        {selected ? <PaymentDrawer data={selected} closeHref={closeHref} returnTo={returnTo} /> : null}
      </div>
    </main>
  );
}
