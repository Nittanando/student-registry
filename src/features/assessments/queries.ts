import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { buildPage, toSkipTake, type Paginated } from "@/shared/lib/pagination";
import { prisma } from "@/shared/lib/prisma";
import { assessmentStatus, formatLateBy, type AssessmentStatus } from "./domain";
import type { AssessmentsQuery } from "./schema";

export interface AssessmentRow {
  id: string;
  module: string;
  title: string;
  deadline: Date;
  status: AssessmentStatus;
  programme_code: string;
  submitted: number;
  late: number;
}

export async function listAssessments(q: AssessmentsQuery, now = new Date()): Promise<Paginated<AssessmentRow>> {
  const and: Prisma.AssessmentWhereInput[] = [{ is_active: true }];
  if (q.programme_id) and.push({ programme_id: q.programme_id });
  if (q.status === "OPEN") and.push({ deadline: { gte: now } });
  if (q.status === "PAST_DEADLINE") and.push({ deadline: { lt: now } });
  if (q.search) {
    and.push({ OR: [{ title: { contains: q.search, mode: "insensitive" } }, { module: { contains: q.search, mode: "insensitive" } }] });
  }
  const where: Prisma.AssessmentWhereInput = { AND: and };

  const [total, rows] = await Promise.all([
    prisma.assessment.count({ where }),
    prisma.assessment.findMany({
      where,
      orderBy: [{ deadline: "desc" }, { id: "asc" }],
      ...toSkipTake(q),
      select: { id: true, module: true, title: true, deadline: true, programme: { select: { code: true } } },
    }),
  ]);
  const ids = rows.map((r) => r.id);
  const [subs, late] = await Promise.all([
    prisma.submission.groupBy({ by: ["assessment_id"], where: { assessment_id: { in: ids }, is_active: true }, _count: { _all: true } }),
    prisma.submission.groupBy({ by: ["assessment_id"], where: { assessment_id: { in: ids }, is_active: true, is_late: true }, _count: { _all: true } }),
  ]);
  const n = (g: { assessment_id: string; _count: { _all: number } }[], id: string) => g.find((x) => x.assessment_id === id)?._count._all ?? 0;
  return buildPage(
    rows.map((r) => ({
      id: r.id,
      module: r.module,
      title: r.title,
      deadline: r.deadline,
      status: assessmentStatus(r.deadline, now),
      programme_code: r.programme.code,
      submitted: n(subs, r.id),
      late: n(late, r.id),
    })),
    total,
    q,
  );
}

export interface AssessmentDetail {
  id: string;
  title: string;
  module: string;
  deadline: Date;
  programme: { id: string; code: string; name: string };
  /** Any submission (even inactive) locks the programme. */
  programme_locked: boolean;
}

export async function getAssessment(id: string): Promise<AssessmentDetail | null> {
  const a = await prisma.assessment.findFirst({
    where: { id, is_active: true },
    select: { id: true, title: true, module: true, deadline: true, programme: { select: { id: true, code: true, name: true } } },
  });
  if (!a) return null;
  const locked = (await prisma.submission.count({ where: { assessment_id: id } })) > 0;
  return { ...a, programme_locked: locked };
}

export interface SubmissionEntry {
  student_ref_id: string;
  student_id: string;
  full_name: string;
  submission: null | {
    id: string;
    file_name: string;
    submitted_at: Date;
    is_late: boolean;
    late_by: string | null;
  };
}

export interface SubmissionsView {
  counts: { submitted: number; ontime: number; late: number; missing: number };
  rows: Paginated<SubmissionEntry>;
}

const studentWhere = (programmeId: string): Prisma.StudentWhereInput => ({
  programme_id: programmeId,
  is_active: true,
  student_id: { not: null },
  user: { role: "STUDENT", account_status: "ACTIVE", is_active: true },
});

/**
 * The submissions inspector. "Missing" = students currently ENROLLED on the programme with no active
 * submission (deferred and withdrawn students are not expected to submit).
 */
export async function getSubmissionsView(
  a: Pick<AssessmentDetail, "id" | "deadline" | "programme">,
  q: Pick<AssessmentsQuery, "filter" | "sq" | "spage">,
  limit = 8,
): Promise<SubmissionsView> {
  const base: Prisma.SubmissionWhereInput = { assessment_id: a.id, is_active: true };
  const missingWhere: Prisma.StudentWhereInput = {
    ...studentWhere(a.programme.id),
    enrolment_status: "ENROLLED",
    submissions: { none: { assessment_id: a.id, is_active: true } },
  };
  const [submitted, late, missing] = await Promise.all([
    prisma.submission.count({ where: base }),
    prisma.submission.count({ where: { ...base, is_late: true } }),
    prisma.student.count({ where: missingWhere }),
  ]);
  const counts = { submitted, late, ontime: submitted - late, missing };
  const page = { page: q.spage, limit };

  const search = q.sq
    ? ([
        { full_name: { contains: q.sq, mode: "insensitive" } },
        { student_id: { contains: q.sq, mode: "insensitive" } },
      ] satisfies Prisma.StudentWhereInput[])
    : null;

  if (q.filter === "missing") {
    const where: Prisma.StudentWhereInput = { ...missingWhere, ...(search ? { OR: search } : {}) };
    const [total, students] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({ where, orderBy: { student_id: "asc" }, ...toSkipTake(page), select: { id: true, student_id: true, full_name: true } }),
    ]);
    return {
      counts,
      rows: buildPage(students.map((s) => ({ student_ref_id: s.id, student_id: s.student_id!, full_name: s.full_name, submission: null })), total, page),
    };
  }

  const where: Prisma.SubmissionWhereInput = {
    ...base,
    ...(q.filter === "late" ? { is_late: true } : q.filter === "ontime" ? { is_late: false } : {}),
    ...(search ? { student: { OR: search } } : {}),
  };
  const [total, subs] = await Promise.all([
    prisma.submission.count({ where }),
    prisma.submission.findMany({
      where,
      orderBy: [{ submitted_at: "desc" }, { id: "asc" }],
      ...toSkipTake(page),
      select: {
        id: true,
        file_name: true,
        submitted_at: true,
        is_late: true,
        student: { select: { id: true, student_id: true, full_name: true } },
      },
    }),
  ]);
  return {
    counts,
    rows: buildPage(
      subs.map((s) => ({
        student_ref_id: s.student.id,
        student_id: s.student.student_id ?? "",
        full_name: s.student.full_name,
        submission: {
          id: s.id,
          file_name: s.file_name,
          submitted_at: s.submitted_at,
          is_late: s.is_late,
          late_by: s.is_late ? formatLateBy(s.submitted_at, a.deadline) : null,
        },
      })),
      total,
      page,
    ),
  };
}
