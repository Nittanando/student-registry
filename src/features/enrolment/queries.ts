import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { summarizeFees, type FeeSummary } from "@/features/fees/domain";
import { buildPage, toSkipTake, type Paginated } from "@/shared/lib/pagination";
import { prisma } from "@/shared/lib/prisma";
import type { EnrolmentStatus, StudentsQuery } from "./schema";

export interface StudentRow {
  id: string;
  student_id: string;
  full_name: string;
  email: string;
  academic_year: number;
  enrolment_status: EnrolmentStatus;
  programme: { id: string; code: string; name: string };
  fees: FeeSummary | null;
}

export interface StudentDetail extends StudentRow {
  date_of_birth: Date;
  programme: { id: string; code: string; name: string; tuition_fee: string };
  due_date: Date | null;
  created_at: Date;
  created_by_name: string | null;
}

/** Approved, active students only (pending/rejected applicants live in the approval queue). */
const approvedWhere: Prisma.StudentWhereInput = {
  is_active: true,
  student_id: { not: null },
  user: { role: "STUDENT", account_status: "ACTIVE", is_active: true },
};

const select = {
  id: true,
  student_id: true,
  full_name: true,
  date_of_birth: true,
  academic_year: true,
  enrolment_status: true,
  created_at: true,
  created_by: true,
  user: { select: { email: true } },
  programme: { select: { id: true, code: true, name: true, tuition_fee: true } },
  fee_account: {
    select: {
      total_amount: true,
      due_date: true,
      // Voided payments (is_active = false) never count toward balances.
      payments: { where: { is_active: true }, select: { amount: true } },
    },
  },
} satisfies Prisma.StudentSelect;

type Row = Prisma.StudentGetPayload<{ select: typeof select }>;

function toRow(r: Row, today: Date): StudentRow {
  return {
    id: r.id,
    student_id: r.student_id!,
    full_name: r.full_name,
    email: r.user.email,
    academic_year: r.academic_year,
    enrolment_status: r.enrolment_status,
    programme: { id: r.programme.id, code: r.programme.code, name: r.programme.name },
    fees: r.fee_account
      ? summarizeFees({
          total_amount: r.fee_account.total_amount,
          payments: r.fee_account.payments.map((p) => p.amount),
          due_date: r.fee_account.due_date,
          today,
        })
      : null,
  };
}

function buildWhere(q: StudentsQuery): Prisma.StudentWhereInput {
  const and: Prisma.StudentWhereInput[] = [approvedWhere];
  if (q.programme_id) and.push({ programme_id: q.programme_id });
  if (q.academic_year) and.push({ academic_year: q.academic_year });
  if (q.enrolment_status) and.push({ enrolment_status: q.enrolment_status });
  if (q.search) {
    and.push({
      OR: [
        { full_name: { contains: q.search, mode: "insensitive" } },
        { student_id: { contains: q.search, mode: "insensitive" } },
        { user: { email: { contains: q.search, mode: "insensitive" } } },
      ],
    });
  }
  return { AND: and };
}

export async function listStudents(q: StudentsQuery, today = new Date()): Promise<Paginated<StudentRow>> {
  const where = buildWhere(q);
  const [total, rows] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      select,
      orderBy: [{ student_id: "asc" }],
      ...toSkipTake(q),
    }),
  ]);
  return buildPage(rows.map((r) => toRow(r, today)), total, q);
}

export async function getStudent(id: string, today = new Date()): Promise<StudentDetail | null> {
  const r = await prisma.student.findFirst({ where: { AND: [approvedWhere, { id }] }, select });
  if (!r) return null;
  const creator = r.created_by
    ? await prisma.user.findUnique({
        where: { id: r.created_by },
        select: { email: true, student: { select: { full_name: true } } },
      })
    : null;
  return {
    ...toRow(r, today),
    date_of_birth: r.date_of_birth,
    programme: { ...r.programme, tuition_fee: r.programme.tuition_fee.toString() },
    due_date: r.fee_account?.due_date ?? null,
    created_at: r.created_at,
    // Staff accounts have no student record, so fall back to their email.
    created_by_name: creator ? (creator.student?.full_name ?? creator.email) : null,
  };
}

export interface DirectorySummary {
  total: number;
  enrolled: number;
  deferred: number;
  /** Students with an outstanding balance past the due date. */
  fee_holds: number;
}

/** Whole-directory KPIs (not affected by filters). */
export async function getDirectorySummary(today = new Date()): Promise<DirectorySummary> {
  const [total, enrolled, deferred, holds] = await Promise.all([
    prisma.student.count({ where: approvedWhere }),
    prisma.student.count({ where: { AND: [approvedWhere, { enrolment_status: "ENROLLED" }] } }),
    prisma.student.count({ where: { AND: [approvedWhere, { enrolment_status: "DEFERRED" }] } }),
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*)::bigint AS n
      FROM fee_accounts fa
      JOIN students s ON s.id = fa.student_ref_id
      JOIN users u ON u.id = s.user_id
      WHERE fa.is_active AND s.is_active AND s.student_id IS NOT NULL
        AND u.role = 'STUDENT' AND u.account_status = 'ACTIVE' AND u.is_active
        AND fa.due_date < ${today}::date
        AND fa.total_amount > COALESCE(
          (SELECT sum(p.amount) FROM payments p WHERE p.fee_account_id = fa.id AND p.is_active), 0)`,
  ]);
  return { total, enrolled, deferred, fee_holds: Number(holds[0]?.n ?? 0) };
}

/** Academic years that have at least one approved student, newest first (filter options). */
export async function listStudentYears(): Promise<number[]> {
  const rows = await prisma.student.findMany({
    where: approvedWhere,
    distinct: ["academic_year"],
    select: { academic_year: true },
    orderBy: { academic_year: "desc" },
  });
  return rows.map((r) => r.academic_year);
}
