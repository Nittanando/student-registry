import "server-only";
import { getOverdueBalances } from "@/features/fees/queries";
import { prisma } from "@/shared/lib/prisma";
import { gradableWhere } from "./queries";
import { classify, needsFeeHoldConfirmation, normaliseVisibility } from "./domain";

export type SaveGradeResult =
  | { ok: true; created: boolean }
  | { ok: false; reason: "not_found" | "fee_hold_unconfirmed"; outstanding?: number };

/**
 * Upserts one grade on [student_ref_id, assessment_id]. The classification is ALWAYS derived here
 * from the score; whatever the client sent is ignored. Grades can be edited at any time, including
 * after publication; `updated_by` records the editor. Publishing for a student with an overdue
 * balance is allowed only with explicit confirmation.
 */
export async function saveGrade(input: {
  assessment_id: string;
  student_ref_id: string;
  score: number;
  is_published: boolean;
  withhold_reason?: string | null;
  confirm_fee_hold?: boolean;
  actor_id: string;
  today?: Date;
}): Promise<SaveGradeResult> {
  const assessment = await prisma.assessment.findFirst({
    where: { id: input.assessment_id, is_active: true },
    select: { id: true, programme_id: true },
  });
  if (!assessment) return { ok: false, reason: "not_found" };
  const student = await prisma.student.findFirst({
    where: {
      id: input.student_ref_id,
      programme_id: assessment.programme_id,
      is_active: true,
      student_id: { not: null },
      user: { role: "STUDENT", account_status: "ACTIVE", is_active: true },
    },
    select: { id: true },
  });
  if (!student) return { ok: false, reason: "not_found" };

  const vis = normaliseVisibility({ is_published: input.is_published, withhold_reason: input.withhold_reason });
  const holds = await getOverdueBalances(assessment.programme_id, input.today);
  const outstanding = holds.get(student.id);
  if (needsFeeHoldConfirmation({ publishing: vis.is_published, fee_hold: outstanding !== undefined, confirmed: input.confirm_fee_hold === true })) {
    return { ok: false, reason: "fee_hold_unconfirmed", outstanding };
  }

  const key = { student_ref_id_assessment_id: { student_ref_id: student.id, assessment_id: assessment.id } };
  const existing = await prisma.grade.findUnique({ where: key, select: { id: true } });
  await prisma.grade.upsert({
    where: key,
    create: {
      student_ref_id: student.id,
      assessment_id: assessment.id,
      score: input.score,
      classification: classify(input.score),
      ...vis,
      created_by: input.actor_id,
      updated_by: input.actor_id,
    },
    update: { score: input.score, classification: classify(input.score), ...vis, is_active: true, updated_by: input.actor_id },
  });
  return { ok: true, created: !existing };
}

/**
 * Publishes graded, still-withheld results for the assessment that are eligible:
 *  - the student is on the marksheet (same population as the button count),
 *  - the student has NO fee hold, and
 *  - the result has no withhold reason: a reason means staff withheld it on purpose.
 * Returns how many were published.
 */
export async function bulkPublishEligible(input: { assessment_id: string; actor_id: string; today?: Date }): Promise<{ ok: boolean; published: number }> {
  const assessment = await prisma.assessment.findFirst({ where: { id: input.assessment_id, is_active: true }, select: { id: true, programme_id: true } });
  if (!assessment) return { ok: false, published: 0 };
  const holds = await getOverdueBalances(assessment.programme_id, input.today);
  const pending = await prisma.grade.findMany({
    where: { assessment_id: assessment.id, is_active: true, is_published: false, withhold_reason: null, student: gradableWhere(assessment) },
    select: { id: true, student_ref_id: true },
  });
  const ids = pending.filter((g) => !holds.has(g.student_ref_id)).map((g) => g.id);
  if (ids.length === 0) return { ok: true, published: 0 };
  const r = await prisma.grade.updateMany({
    where: { id: { in: ids }, is_published: false, withhold_reason: null },
    data: { is_published: true, updated_by: input.actor_id },
  });
  return { ok: true, published: r.count };
}
