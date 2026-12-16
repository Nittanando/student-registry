import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { peekNextStudentId } from "@/features/enrolment/service";
import { buildPage, toSkipTake, type Paginated } from "@/shared/lib/pagination";
import { prisma } from "@/shared/lib/prisma";
import type { ApprovalsQuery } from "./schema";

export interface ApplicationRow {
  user_id: string;
  full_name: string;
  email: string;
  date_of_birth: Date;
  academic_year: number;
  submitted_at: Date;
  account_status: "PENDING" | "REJECTED";
  programme: { id: string; code: string; name: string; tuition_fee: string };
}

export interface ApplicationDetail extends ApplicationRow {
  rejection_reason: string | null;
  /** What the next approval would assign. A preview only; nothing is reserved. */
  next_student_id: string;
}

const select = {
  id: true,
  email: true,
  account_status: true,
  created_at: true,
  rejection_reason: true,
  student: {
    select: {
      full_name: true,
      date_of_birth: true,
      academic_year: true,
      programme: { select: { id: true, code: true, name: true, tuition_fee: true } },
    },
  },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof select }>;

function toRow(u: UserRow): ApplicationRow {
  const s = u.student!;
  return {
    user_id: u.id,
    full_name: s.full_name,
    email: u.email,
    date_of_birth: s.date_of_birth,
    academic_year: s.academic_year,
    submitted_at: u.created_at,
    account_status: u.account_status as "PENDING" | "REJECTED",
    programme: { ...s.programme, tuition_fee: s.programme.tuition_fee.toString() },
  };
}

/** Self-registrations awaiting a decision (or rejected). Scoped to active student users. */
function baseWhere(): Prisma.UserWhereInput {
  return { role: "STUDENT", is_active: true, student: { isNot: null } };
}

export async function listApplications(q: ApprovalsQuery): Promise<Paginated<ApplicationRow>> {
  const where: Prisma.UserWhereInput = {
    ...baseWhere(),
    account_status: q.account_status,
    ...(q.programme_id ? { student: { programme_id: q.programme_id } } : {}),
    ...(q.search
      ? {
          OR: [
            { email: { contains: q.search, mode: "insensitive" } },
            { student: { full_name: { contains: q.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  // Oldest first by default: the queue is worked in arrival order.
  const orderBy: Prisma.UserOrderByWithRelationInput =
    q.sort_by === "full_name"
      ? { student: { full_name: q.sort_order } }
      : { created_at: q.sort_by === "created_at" ? q.sort_order : "asc" };

  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: [orderBy, { id: "asc" }], select, ...toSkipTake(q) }),
    prisma.user.count({ where }),
  ]);
  return buildPage(rows.map(toRow), total, q);
}

export async function countApplicationsByStatus(): Promise<{ PENDING: number; REJECTED: number }> {
  const groups = await prisma.user.groupBy({
    by: ["account_status"],
    where: { ...baseWhere(), account_status: { in: ["PENDING", "REJECTED"] } },
    _count: { _all: true },
  });
  const count = (s: "PENDING" | "REJECTED") => groups.find((g) => g.account_status === s)?._count._all ?? 0;
  return { PENDING: count("PENDING"), REJECTED: count("REJECTED") };
}

export async function countPendingApplications(): Promise<number> {
  return prisma.user.count({ where: { ...baseWhere(), account_status: "PENDING" } });
}

/** One applicant for the review drawer, or null if not found / no longer awaiting a decision. */
export async function getApplication(userId: string): Promise<ApplicationDetail | null> {
  const user = await prisma.user.findFirst({
    where: { ...baseWhere(), id: userId, account_status: { in: ["PENDING", "REJECTED"] } },
    select,
  });
  if (!user) return null;
  const row = toRow(user);
  return {
    ...row,
    rejection_reason: user.rejection_reason,
    next_student_id: await peekNextStudentId(prisma, row.academic_year),
  };
}
