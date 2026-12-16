import "server-only";
import { activateStudentRecord } from "@/features/enrolment/service";
import { prisma } from "@/shared/lib/prisma";

export type ApprovalResult =
  | { ok: true; student_id: string }
  | { ok: false; reason: "not_actionable" };

export type RejectionResult = { ok: true } | { ok: false; reason: "not_actionable" };

/**
 * Approves a self-registration (PENDING, or REJECTED being re-approved).
 *
 * Race safety: the status flip is a conditional `updateMany`, so when two staff members
 * approve the same applicant at once exactly one wins (count = 1) and the other gets
 * `not_actionable`. The Student ID and fee account are created in the SAME transaction, so
 * an applicant is never left ACTIVE without them, and a failure rolls the ID counter back.
 */
export async function approveRegistration(input: {
  user_id: string;
  actor_id: string;
  now?: Date;
}): Promise<ApprovalResult> {
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({
      where: {
        id: input.user_id,
        role: "STUDENT",
        is_active: true,
        account_status: { in: ["PENDING", "REJECTED"] },
        student: { isNot: null },
      },
      data: { account_status: "ACTIVE", rejection_reason: null, updated_by: input.actor_id },
    });
    if (claimed.count === 0) return { ok: false, reason: "not_actionable" } as const;

    const student = await tx.student.findUniqueOrThrow({
      where: { user_id: input.user_id },
      select: { id: true },
    });
    const { student_id } = await activateStudentRecord(tx, {
      student_ref_id: student.id,
      actor_id: input.actor_id,
      now: input.now,
    });
    return { ok: true, student_id } as const;
  });
}

/** Rejects a PENDING applicant. The reason is optional and internal to staff. */
export async function rejectRegistration(input: {
  user_id: string;
  actor_id: string;
  reason?: string | null;
}): Promise<RejectionResult> {
  const reason = input.reason?.trim() || null;
  const result = await prisma.user.updateMany({
    where: { id: input.user_id, role: "STUDENT", is_active: true, account_status: "PENDING" },
    data: { account_status: "REJECTED", rejection_reason: reason, updated_by: input.actor_id },
  });
  return result.count === 1 ? { ok: true } : { ok: false, reason: "not_actionable" };
}
