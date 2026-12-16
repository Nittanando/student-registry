import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getOverdueBalances } from "@/features/fees/queries";
import { buildPage, toSkipTake, type Paginated } from "@/shared/lib/pagination";
import { prisma } from "@/shared/lib/prisma";
import { submissionState, type Classification, type SubmissionState } from "./domain";
import type { MarksheetQuery } from "./schema";

export interface AssessmentOption {
  id: string;
  module: string;
  title: string;
  programme_id: string;
  programme_code: string;
}

/** Active assessments for the picker, newest deadline first, optionally narrowed to one programme. */
export async function listAssessmentOptions(programmeId?: string): Promise<AssessmentOption[]> {
  const rows = await prisma.assessment.findMany({
    where: { is_active: true, ...(programmeId ? { programme_id: programmeId } : {}) },
    orderBy: [{ deadline: "desc" }, { id: "asc" }],
    take: 200,
    select: { id: true, module: true, title: true, programme: { select: { id: true, code: true } } },
  });
  return rows.map((r) => ({ id: r.id, module: r.module, title: r.title, programme_id: r.programme.id, programme_code: r.programme.code }));
}

export interface MarksheetRow {
  student_ref_id: string;
  student_id: string;
  full_name: string;
  submission: SubmissionState;
  grade: null | { score: number; classification: Classification; is_published: boolean; withhold_reason: string | null };
  /** Outstanding pence when the student has a fee hold, otherwise null. */
  fee_hold: number | null;
}

export interface MarksheetSummary {
  graded: number;
  published: number;
  withheld: number;
  /** Graded, withheld WITHOUT a reason, and without a fee hold: exactly what "Bulk Publish Eligible" publishes. */
  eligible: number;
  fee_holds: number;
}

/** Students on the programme who are expected to be graded: ENROLLED/COMPLETED, or already submitted or graded. */
export const gradableWhere = (a: { id: string; programme_id: string }): Prisma.StudentWhereInput => ({
  programme_id: a.programme_id,
  is_active: true,
  student_id: { not: null },
  user: { role: "STUDENT", account_status: "ACTIVE", is_active: true },
  OR: [
    { enrolment_status: { in: ["ENROLLED", "COMPLETED"] } },
    { submissions: { some: { assessment_id: a.id, is_active: true } } },
    { grades: { some: { assessment_id: a.id, is_active: true } } },
  ],
});

export async function getAssessmentForMarksheet(id: string) {
  return prisma.assessment.findFirst({
    where: { id, is_active: true },
    select: { id: true, title: true, module: true, deadline: true, programme: { select: { id: true, code: true, name: true } } },
  });
}

export async function getMarksheet(
  a: { id: string; programme: { id: string } },
  q: MarksheetQuery,
  today = new Date(),
): Promise<{ rows: Paginated<MarksheetRow>; summary: MarksheetSummary }> {
  const base = gradableWhere({ id: a.id, programme_id: a.programme.id });
  const holds = await getOverdueBalances(a.programme.id, today);

  const and: Prisma.StudentWhereInput[] = [base];
  const gradeWhere: Prisma.GradeWhereInput = { assessment_id: a.id, is_active: true };
  if (q.classification) gradeWhere.classification = q.classification as Classification;
  if (q.is_published) gradeWhere.is_published = q.is_published === "true";
  if (q.classification || q.is_published) and.push({ grades: { some: gradeWhere } });
  if (q.fee_hold) and.push({ id: { in: [...holds.keys()] } });
  if (q.search) {
    and.push({
      OR: [
        { full_name: { contains: q.search, mode: "insensitive" } },
        { student_id: { contains: q.search, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.StudentWhereInput = { AND: and };

  const [total, students, graded] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      orderBy: { student_id: "asc" },
      ...toSkipTake(q),
      select: {
        id: true,
        student_id: true,
        full_name: true,
        submissions: { where: { assessment_id: a.id, is_active: true }, select: { is_late: true }, take: 1 },
        grades: { where: { assessment_id: a.id, is_active: true }, select: { score: true, classification: true, is_published: true, withhold_reason: true }, take: 1 },
      },
    }),
    prisma.grade.findMany({
      where: { assessment_id: a.id, is_active: true, student: base },
      select: { student_ref_id: true, is_published: true, withhold_reason: true },
    }),
  ]);

  const published = graded.filter((g) => g.is_published).length;
  const summary: MarksheetSummary = {
    graded: graded.length,
    published,
    withheld: graded.length - published,
    eligible: graded.filter((g) => !g.is_published && g.withhold_reason === null && !holds.has(g.student_ref_id)).length,
    fee_holds: holds.size,
  };

  const rows: MarksheetRow[] = students.map((s) => ({
    student_ref_id: s.id,
    student_id: s.student_id!,
    full_name: s.full_name,
    submission: submissionState(s.submissions[0] ?? null),
    grade: s.grades[0] ?? null,
    fee_hold: holds.get(s.id) ?? null,
  }));
  return { rows: buildPage(rows, total, q), summary };
}

/** One row for the grade drawer (independent of the list's filters and page). */
export async function getGradeRow(a: { id: string; programme: { id: string } }, studentRefId: string, today = new Date()): Promise<MarksheetRow | null> {
  const s = await prisma.student.findFirst({
    where: { AND: [gradableWhere({ id: a.id, programme_id: a.programme.id }), { id: studentRefId }] },
    select: {
      id: true,
      student_id: true,
      full_name: true,
      submissions: { where: { assessment_id: a.id, is_active: true }, select: { is_late: true }, take: 1 },
      grades: { where: { assessment_id: a.id, is_active: true }, select: { score: true, classification: true, is_published: true, withhold_reason: true }, take: 1 },
    },
  });
  if (!s) return null;
  const holds = await getOverdueBalances(a.programme.id, today);
  return {
    student_ref_id: s.id,
    student_id: s.student_id!,
    full_name: s.full_name,
    submission: submissionState(s.submissions[0] ?? null),
    grade: s.grades[0] ?? null,
    fee_hold: holds.get(s.id) ?? null,
  };
}
