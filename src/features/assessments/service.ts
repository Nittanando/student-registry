import "server-only";
import { prisma } from "@/shared/lib/prisma";
import { checkUpload, isLateSubmission, maxFileBytes, type FileCheck } from "./domain";
import { deleteUpload, saveUpload } from "./storage";

const isUniqueViolation = (e: unknown) =>
  typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002";

// ───────────── Assessment management (staff) ─────────────

export type SaveAssessmentResult =
  | { ok: true; id: string }
  | { ok: false; reason: "invalid_programme" | "not_found" | "programme_locked" };

export async function createAssessment(input: {
  title: string;
  module: string;
  programme_id: string;
  deadline: Date;
  actor_id: string;
}): Promise<SaveAssessmentResult> {
  const programme = await prisma.programme.findFirst({ where: { id: input.programme_id, is_active: true }, select: { id: true } });
  if (!programme) return { ok: false, reason: "invalid_programme" };
  const a = await prisma.assessment.create({
    data: {
      title: input.title,
      module: input.module,
      programme_id: input.programme_id,
      deadline: input.deadline,
      created_by: input.actor_id,
      updated_by: input.actor_id,
    },
    select: { id: true },
  });
  return { ok: true, id: a.id };
}

/**
 * Edits an assessment. The programme cannot change once ANY submission exists (active or not),
 * otherwise students of the old programme would keep work against an assessment that is no longer
 * theirs. Editing the deadline never changes `is_late` on existing submissions: it is frozen.
 */
export async function updateAssessment(input: {
  id: string;
  title: string;
  module: string;
  programme_id: string;
  deadline: Date;
  actor_id: string;
}): Promise<SaveAssessmentResult> {
  return prisma.$transaction(async (tx) => {
    // Lock the row FIRST. submitWork takes a shared lock on it, so a submission can never slip in
    // between this count and the programme change (and a late deadline edit is seen by the submit).
    const [current] = await tx.$queryRaw<{ id: string; programme_id: string }[]>`
      SELECT id, programme_id FROM assessments WHERE id = ${input.id} AND is_active FOR UPDATE`;
    if (!current) return { ok: false as const, reason: "not_found" as const };
    if (current.programme_id !== input.programme_id) {
      const programme = await tx.programme.findFirst({ where: { id: input.programme_id, is_active: true }, select: { id: true } });
      if (!programme) return { ok: false as const, reason: "invalid_programme" as const };
      if ((await tx.submission.count({ where: { assessment_id: input.id } })) > 0) {
        return { ok: false as const, reason: "programme_locked" as const };
      }
    }
    await tx.assessment.update({
      where: { id: input.id },
      data: { title: input.title, module: input.module, programme_id: input.programme_id, deadline: input.deadline, updated_by: input.actor_id },
    });
    return { ok: true as const, id: input.id };
  });
}

// ───────────── Student submission ─────────────

export type SubmitResult =
  | { ok: true; submission_id: string; is_late: boolean; replaced: boolean }
  | { ok: false; reason: "not_found" | "not_enrolled" | "wrong_programme" | "resubmission_closed" }
  | { ok: false; reason: "invalid_file"; file: Exclude<FileCheck, { ok: true }>["reason"] };

/**
 * A student submits (or replaces) their work for an assessment.
 *  - Only an active, approved student, currently ENROLLED (not DEFERRED / WITHDRAWN), on the
 *    assessment's programme.
 *  - The file is validated from its real bytes (PDF / DOCX), size-capped, stored under a random
 *    UUID name outside `public/`.
 *  - One submission per student per assessment (DB-unique). Replacing is allowed until the deadline;
 *    after it, a first (late) submission is accepted but an existing one is final.
 *  - `is_late` is computed here, once, and frozen.
 */
export async function submitWork(input: {
  student_ref_id: string;
  assessment_id: string;
  file: { name: string; bytes: Uint8Array };
  now?: Date;
  max_bytes?: number;
}): Promise<SubmitResult> {
  const now = input.now ?? new Date();

  const [student, assessment] = await Promise.all([
    prisma.student.findFirst({
      where: { id: input.student_ref_id, is_active: true, student_id: { not: null }, user: { role: "STUDENT", account_status: "ACTIVE", is_active: true } },
      select: { id: true, user_id: true, programme_id: true, enrolment_status: true },
    }),
    prisma.assessment.findFirst({ where: { id: input.assessment_id, is_active: true }, select: { id: true, programme_id: true, deadline: true } }),
  ]);
  if (!student || !assessment) return { ok: false, reason: "not_found" };
  if (student.enrolment_status !== "ENROLLED") return { ok: false, reason: "not_enrolled" };
  if (student.programme_id !== assessment.programme_id) return { ok: false, reason: "wrong_programme" };

  const check = checkUpload(input.file, input.max_bytes ?? maxFileBytes(process.env.MAX_FILE_SIZE_MB));
  if (!check.ok) return { ok: false, reason: "invalid_file", file: check.reason };

  const stored = await saveUpload(input.file.bytes, check.kind);

  try {
    // A concurrent first submission can win the unique index; one retry then takes the replace path.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await prisma.$transaction(async (tx) => {
          // Shared lock: waits for an in-flight assessment edit, and blocks a programme change until
          // this submission commits. Programme and deadline are re-read HERE, not from the earlier read.
          const [locked] = await tx.$queryRaw<{ programme_id: string; deadline: Date }[]>`
            SELECT programme_id, deadline FROM assessments WHERE id = ${assessment.id} AND is_active FOR SHARE`;
          if (!locked) return { ok: false as const, reason: "not_found" as const };
          if (locked.programme_id !== student.programme_id) return { ok: false as const, reason: "wrong_programme" as const };
          const is_late = isLateSubmission(now, locked.deadline);

          const existing = await tx.submission.findUnique({
            where: { student_ref_id_assessment_id: { student_ref_id: student.id, assessment_id: assessment.id } },
            select: { id: true, stored_path: true, is_active: true },
          });
          if (!existing) {
            const row = await tx.submission.create({
              data: {
                student_ref_id: student.id,
                assessment_id: assessment.id,
                file_name: check.display_name,
                stored_path: stored,
                submitted_at: now,
                is_late,
                created_by: student.user_id,
                updated_by: student.user_id,
              },
              select: { id: true },
            });
            return { ok: true as const, submission_id: row.id, is_late, replaced: false, old: null as string | null };
          }
          if (is_late) {
            return { ok: false as const, reason: "resubmission_closed" as const };
          }
          // Lock the row and re-read the file it points at NOW: two overlapping replacements must
          // each see (and later delete) the true previous file, or the first one is orphaned.
          const [lockedSub] = await tx.$queryRaw<{ stored_path: string }[]>`
            SELECT stored_path FROM submissions WHERE id = ${existing.id} FOR UPDATE`;
          await tx.submission.update({
            where: { id: existing.id },
            data: { file_name: check.display_name, stored_path: stored, submitted_at: now, is_late, is_active: true, updated_by: student.user_id },
          });
          return { ok: true as const, submission_id: existing.id, is_late, replaced: true, old: lockedSub?.stored_path ?? existing.stored_path };
        });
        if (!result.ok) {
          await deleteUpload(stored);
          return result;
        }
        if (result.old) await deleteUpload(result.old); // the replaced file is no longer referenced
        return { ok: true, submission_id: result.submission_id, is_late: result.is_late, replaced: result.replaced };
      } catch (e) {
        if (attempt === 0 && isUniqueViolation(e)) continue;
        throw e;
      }
    }
    throw new Error("unreachable");
  } catch (e) {
    await deleteUpload(stored); // never leave an orphan file behind a failed write
    throw e;
  }
}

