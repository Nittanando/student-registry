import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { buildPage, type Paginated } from "@/shared/lib/pagination";
import { prisma } from "@/shared/lib/prisma";
import { toMinor } from "@/shared/lib/money";
import { summarizeFees, type FeeSummary } from "./domain";
import type { FeesQuery } from "./schema";

export interface FeeRow {
  student_ref_id: string;
  student_id: string;
  full_name: string;
  programme_code: string;
  due_date: Date;
  fees: FeeSummary;
}

/** One row per approved student's fee account, with paid = ACTIVE payments only. */
const accounts = Prisma.sql`
  SELECT fa.id AS fee_account_id, s.id AS student_ref_id, s.student_id, s.full_name,
         p.code AS programme_code, fa.total_amount, fa.due_date,
         COALESCE((SELECT sum(pay.amount) FROM payments pay
                   WHERE pay.fee_account_id = fa.id AND pay.is_active), 0) AS paid
  FROM fee_accounts fa
  JOIN students s ON s.id = fa.student_ref_id
  JOIN users u ON u.id = s.user_id
  JOIN programmes p ON p.id = s.programme_id
  WHERE fa.is_active AND s.is_active AND s.student_id IS NOT NULL
    AND u.role = 'STUDENT' AND u.account_status = 'ACTIVE' AND u.is_active`;

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/** Same definitions as `summarizeFees` / `isOverdue`, expressed in SQL for filtering. */
function filters(q: FeesQuery, today: Date): Prisma.Sql {
  const c: Prisma.Sql[] = [];
  if (q.search) {
    c.push(Prisma.sql`(position(lower(${q.search}) in lower(a.full_name)) > 0
                    OR position(lower(${q.search}) in lower(a.student_id)) > 0)`);
  }
  if (q.programme_id) {
    c.push(Prisma.sql`a.programme_code = (SELECT code FROM programmes WHERE id = ${q.programme_id})`);
  }
  if (q.payment_status === "PAID") c.push(Prisma.sql`a.paid >= a.total_amount`);
  if (q.payment_status === "UNPAID") c.push(Prisma.sql`a.paid = 0 AND a.total_amount > 0`);
  if (q.payment_status === "PARTIAL") c.push(Prisma.sql`a.paid > 0 AND a.paid < a.total_amount`);
  if (q.overdue_only) c.push(Prisma.sql`a.total_amount > a.paid AND a.due_date < ${dateOnly(today)}::date`);
  return c.length ? Prisma.sql`WHERE ${Prisma.join(c, " AND ")}` : Prisma.empty;
}

interface RawRow {
  student_ref_id: string;
  student_id: string;
  full_name: string;
  programme_code: string;
  total_amount: string;
  paid: string;
  due_date: Date;
}

export async function listFeeAccounts(q: FeesQuery, today = new Date()): Promise<Paginated<FeeRow>> {
  const where = filters(q, today);
  const offset = (q.page - 1) * q.limit;
  const [count, rows] = await Promise.all([
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM (${accounts}) a ${where}`,
    prisma.$queryRaw<RawRow[]>`
      SELECT a.student_ref_id, a.student_id, a.full_name, a.programme_code, a.due_date,
             a.total_amount::text AS total_amount, a.paid::text AS paid
      FROM (${accounts}) a ${where}
      ORDER BY a.student_id ASC
      LIMIT ${q.limit} OFFSET ${offset}`,
  ]);
  const data = rows.map((r) => ({
    student_ref_id: r.student_ref_id,
    student_id: r.student_id,
    full_name: r.full_name,
    programme_code: r.programme_code,
    due_date: r.due_date,
    fees: summarizeFees({ total_amount: r.total_amount, payments: [r.paid], due_date: r.due_date, today }),
  }));
  return buildPage(data, Number(count[0]?.n ?? 0), q);
}

export interface LedgerSummary {
  billed: number;
  collected: number;
  overdue_balance: number;
  overdue_accounts: number;
}

/** Whole-ledger totals in pence (not affected by filters). */
export async function getLedgerSummary(today = new Date()): Promise<LedgerSummary> {
  const [r] = await prisma.$queryRaw<
    { billed: string; collected: string; overdue_balance: string; overdue_accounts: bigint }[]
  >`
    SELECT COALESCE(sum(a.total_amount), 0)::text AS billed,
           COALESCE(sum(a.paid), 0)::text AS collected,
           COALESCE(sum(a.total_amount - a.paid) FILTER (WHERE a.total_amount > a.paid AND a.due_date < ${dateOnly(today)}::date), 0)::text AS overdue_balance,
           (count(*) FILTER (WHERE a.total_amount > a.paid AND a.due_date < ${dateOnly(today)}::date))::bigint AS overdue_accounts
    FROM (${accounts}) a`;
  return {
    billed: toMinor(r.billed),
    collected: toMinor(r.collected),
    overdue_balance: toMinor(r.overdue_balance),
    overdue_accounts: Number(r.overdue_accounts),
  };
}

export interface PaymentEntry {
  id: string;
  amount: string;
  payment_date: Date;
  reference_number: string;
  is_active: boolean;
  void_reason: string | null;
  voided_at: Date | null;
  created_at: Date;
}

export interface PaymentDrawerData {
  student_ref_id: string;
  student_id: string;
  full_name: string;
  programme_code: string;
  due_date: Date;
  fees: FeeSummary;
  payments: PaymentEntry[];
}

/** Everything the payment drawer needs, including voided entries (the ledger is append-only). */
export async function getPaymentDrawer(studentRefId: string, today = new Date()): Promise<PaymentDrawerData | null> {
  const s = await prisma.student.findFirst({
    where: {
      id: studentRefId,
      is_active: true,
      student_id: { not: null },
      user: { role: "STUDENT", account_status: "ACTIVE", is_active: true },
      fee_account: { is: { is_active: true } },
    },
    select: {
      id: true,
      student_id: true,
      full_name: true,
      programme: { select: { code: true } },
      fee_account: {
        select: {
          total_amount: true,
          due_date: true,
          payments: { orderBy: [{ payment_date: "desc" }, { created_at: "desc" }] },
        },
      },
    },
  });
  if (!s?.fee_account) return null;
  const fa = s.fee_account;
  return {
    student_ref_id: s.id,
    student_id: s.student_id!,
    full_name: s.full_name,
    programme_code: s.programme.code,
    due_date: fa.due_date,
    fees: summarizeFees({
      total_amount: fa.total_amount,
      payments: fa.payments.filter((p) => p.is_active).map((p) => p.amount),
      due_date: fa.due_date,
      today,
    }),
    payments: fa.payments.map((p) => ({
      id: p.id,
      amount: p.amount.toString(),
      payment_date: p.payment_date,
      reference_number: p.reference_number,
      is_active: p.is_active,
      void_reason: p.void_reason,
      voided_at: p.voided_at,
      created_at: p.created_at,
    })),
  };
}

export interface OverdueRow {
  student_ref_id: string;
  student_id: string;
  full_name: string;
  programme_code: string;
  due_date: Date;
  outstanding: number;
}

/** Overdue accounts for triage: oldest due date first, then largest balance. */
export async function listOverdueAccounts(limit = 5, today = new Date()): Promise<OverdueRow[]> {
  const rows = await prisma.$queryRaw<
    { student_ref_id: string; student_id: string; full_name: string; programme_code: string; due_date: Date; outstanding: string }[]
  >`
    SELECT a.student_ref_id, a.student_id, a.full_name, a.programme_code, a.due_date,
           (a.total_amount - a.paid)::text AS outstanding
    FROM (${accounts}) a
    WHERE a.total_amount > a.paid AND a.due_date < ${dateOnly(today)}::date
    ORDER BY a.due_date ASC, (a.total_amount - a.paid) DESC, a.student_id ASC
    LIMIT ${limit}`;
  return rows.map((r) => ({ ...r, outstanding: toMinor(r.outstanding) }));
}

/**
 * Students of one programme that currently have a fee hold (balance above zero after the due date),
 * as `student_ref_id -> outstanding pence`. Voided payments never count.
 */
export async function getOverdueBalances(programmeId: string, today = new Date()): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<{ student_ref_id: string; outstanding: string }[]>`
    SELECT a.student_ref_id, (a.total_amount - a.paid)::text AS outstanding
    FROM (${accounts}) a
    WHERE a.total_amount > a.paid AND a.due_date < ${dateOnly(today)}::date
      AND a.programme_code = (SELECT code FROM programmes WHERE id = ${programmeId})`;
  return new Map(rows.map((r) => [r.student_ref_id, toMinor(r.outstanding)]));
}
