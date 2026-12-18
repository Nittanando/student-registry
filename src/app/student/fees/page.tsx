import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { PaginationControls } from "@/shared/components/pagination-controls";
import { TBody, TD, TH, THead, TR, Table } from "@/shared/components/ui/table";
import { SearchForm } from "@/features/student-portal/components/search-form";
import { getMyFees } from "@/features/student-portal/queries";
import { myFeesQuerySchema } from "@/features/student-portal/schema";
import { fromMinor } from "@/shared/lib/money";
import { firstValues } from "@/shared/lib/pagination";
import { requireStudent } from "@/shared/lib/session";
import { formatCurrency, formatDate } from "@/shared/lib/utils";
import { academicYearLabel } from "@/features/auth/domain";

export const metadata: Metadata = { title: "Fees & Payments" };

const PATH = "/student/fees";
const money = (minor: number) => formatCurrency(fromMinor(minor));

export default async function StudentFeesPage({ searchParams }: PageProps<"/student/fees">) {
  const { student } = await requireStudent(); // every page guards itself; the layout is only a shell
  const q = myFeesQuerySchema.parse(firstValues(await searchParams));
  const f = await getMyFees(student.id, q); // always the signed-in student's own account

  if (!f) {
    return (
      <main className="flex flex-col gap-5 p-4 lg:p-6">
        <h1 className="text-lg font-semibold tracking-tight">Fees &amp; Payments</h1>
        <p className="rounded-md border border-hairline bg-card px-4 py-12 text-center text-[13px] text-muted">No fee account is set up for you yet. Please contact the Registry Office.</p>
      </main>
    );
  }
  const { fees } = f;
  const params = { search: q.search, limit: q.limit !== 10 ? String(q.limit) : undefined };

  return (
    <main className="flex flex-col gap-5 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-tight">Fees &amp; Payments</h1>

      {fees.is_overdue ? (
        <Alert tone="danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <strong className="font-medium">Payment Overdue:</strong> An outstanding balance of <span className="num">{money(fees.outstanding)}</span> was due on{" "}
            <span className="num">{formatDate(f.due_date)}</span>. Please contact Registry to clear your account and avoid result holds.
          </p>
        </Alert>
      ) : null}

      <section aria-label="Fee summary" className="grid gap-4 md:grid-cols-3">
        <article className="flex flex-col gap-1 rounded-md border border-hairline bg-card p-4">
          <span className="text-xs text-muted">Programme Tuition Fee</span>
          <span className="num text-xl font-semibold">{money(fees.billed)}</span>
          <span className="text-xs text-muted">
            {f.programme_name} · <span className="num">{academicYearLabel(f.academic_year)}</span>
          </span>
        </article>
        <article className="flex flex-col gap-1 rounded-md border border-hairline bg-card p-4">
          <span className="text-xs text-muted">Total Paid to Date</span>
          <span className="num text-xl font-semibold">{money(fees.paid)}</span>
          <span className="text-xs text-muted">
            {f.active_payment_count} verified {f.active_payment_count === 1 ? "transaction" : "transactions"}
          </span>
        </article>
        <article className="flex flex-col gap-1 rounded-md border border-hairline bg-card p-4">
          <span className="flex items-center justify-between text-xs text-muted">
            Outstanding Balance
            {fees.is_overdue ? <Badge tone="rose">Overdue</Badge> : fees.outstanding === 0 ? <Badge tone="emerald">Account Clear</Badge> : <Badge tone="amber">Due</Badge>}
          </span>
          <span className="num text-xl font-semibold">{money(fees.outstanding)}</span>
          <span className="text-xs text-muted">
            {fees.outstanding === 0 ? "Fully paid" : <>Due <span className="num">{formatDate(f.due_date)}</span></>}
          </span>
        </article>
      </section>

      <SearchForm action={PATH} label="Payment filters" placeholder="Search reference number" search={q.search} />

      <section aria-label="Payment history" className="overflow-x-auto rounded-md border border-hairline bg-card">
        <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
          <h2 className="text-sm font-medium">Payment History</h2>
          <span className="num text-xs text-muted">
            {f.payments.meta.total_count} {f.payments.meta.total_count === 1 ? "Record" : "Records"}
          </span>
        </div>
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>Payment Date</TH>
              <TH>Reference Number</TH>
              <TH className="text-right">Amount Paid</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {f.payments.data.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={4} className="py-12 text-center text-muted">
                  {q.search ? "No payments match this search." : "No payments recorded yet."}
                </TD>
              </TR>
            ) : (
              f.payments.data.map((p) => (
                <TR key={p.id}>
                  <TD className="num whitespace-nowrap">{formatDate(p.payment_date)}</TD>
                  <TD className="num">{p.reference_number}</TD>
                  <TD className="num whitespace-nowrap text-right">{formatCurrency(p.amount)}</TD>
                  <TD>
                    <Badge tone="emerald" dot>
                      Verified
                    </Badge>
                  </TD>
                </TR>
              ))
            )}
          </TBody>
        </Table>
        <PaginationControls pathname={PATH} params={params} meta={f.payments.meta} />
      </section>
    </main>
  );
}
