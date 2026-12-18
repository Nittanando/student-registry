import "server-only";
import { countPendingApplications, listApplications } from "@/features/auth/approvals-queries";
import { approvalsQuerySchema } from "@/features/auth/schema";
import { getLedgerSummary, listOverdueAccounts } from "@/features/fees/queries";
import { prisma } from "@/shared/lib/prisma";

export interface AssessmentRow {
  id: string;
  module: string;
  title: string;
  deadline: Date;
  programme_code: string;
  submitted: number;
  expected: number;
  late: number;
}

export interface AssessmentOverview {
  /** Active assessments whose deadline has not passed. */
  active_count: number;
  programme_count: number;
  rows: AssessmentRow[];
}

/**
 * Upcoming assessments (soonest first), topped up with the most recently closed ones.
 * `expected` = approved students currently ENROLLED on the assessment's programme.
 */
export async function getAssessmentOverview(now = new Date(), limit = 4): Promise<AssessmentOverview> {
  const open = { is_active: true, deadline: { gte: now } };
  const [activeCount, programmes, upcoming] = await Promise.all([
    prisma.assessment.count({ where: open }),
    prisma.assessment.findMany({ where: open, distinct: ["programme_id"], select: { programme_id: true } }),
    prisma.assessment.findMany({
      where: open,
      orderBy: { deadline: "asc" },
      take: limit,
      select: { id: true, module: true, title: true, deadline: true, programme: { select: { id: true, code: true } } },
    }),
  ]);
  const recent =
    upcoming.length < limit
      ? await prisma.assessment.findMany({
          where: { is_active: true, deadline: { lt: now } },
          orderBy: { deadline: "desc" },
          take: limit - upcoming.length,
          select: { id: true, module: true, title: true, deadline: true, programme: { select: { id: true, code: true } } },
        })
      : [];
  const picked = [...upcoming, ...recent];
  const ids = picked.map((a) => a.id);
  const programmeIds = [...new Set(picked.map((a) => a.programme.id))];

  const [subs, late, students] = await Promise.all([
    prisma.submission.groupBy({ by: ["assessment_id"], where: { assessment_id: { in: ids }, is_active: true }, _count: { _all: true } }),
    prisma.submission.groupBy({ by: ["assessment_id"], where: { assessment_id: { in: ids }, is_active: true, is_late: true }, _count: { _all: true } }),
    prisma.student.groupBy({
      by: ["programme_id"],
      where: {
        programme_id: { in: programmeIds },
        is_active: true,
        enrolment_status: "ENROLLED",
        student_id: { not: null },
        user: { role: "STUDENT", account_status: "ACTIVE", is_active: true },
      },
      _count: { _all: true },
    }),
  ]);
  const count = (rows: { assessment_id: string; _count: { _all: number } }[], id: string) =>
    rows.find((r) => r.assessment_id === id)?._count._all ?? 0;

  return {
    active_count: activeCount,
    programme_count: programmes.length,
    rows: picked.map((a) => ({
      id: a.id,
      module: a.module,
      title: a.title,
      deadline: a.deadline,
      programme_code: a.programme.code,
      submitted: count(subs, a.id),
      late: count(late, a.id),
      expected: students.find((s) => s.programme_id === a.programme.id)?._count._all ?? 0,
    })),
  };
}

/** Everything the staff dashboard shows, fetched in parallel. */
export async function getDashboard(now = new Date()) {
  const [enrolled, total, pending, ledger, overdue, queue, assessments] = await Promise.all([
    prisma.student.count({
      where: { is_active: true, enrolment_status: "ENROLLED", student_id: { not: null }, user: { account_status: "ACTIVE", is_active: true } },
    }),
    prisma.student.count({ where: { is_active: true, student_id: { not: null }, user: { account_status: "ACTIVE", is_active: true } } }),
    countPendingApplications(),
    getLedgerSummary(now),
    listOverdueAccounts(5, now),
    listApplications(approvalsQuerySchema.parse({ account_status: "PENDING", limit: "5" })),
    getAssessmentOverview(now),
  ]);
  return { enrolled, total, pending, ledger, overdue, queue: queue.data, assessments };
}
