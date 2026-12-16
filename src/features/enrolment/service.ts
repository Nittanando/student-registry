import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { feeDueDate } from "@/features/fees/domain";
import { formatStudentId } from "./domain";

export type Tx = Prisma.TransactionClient;

/**
 * Atomically reserves the next Student ID for an academic year.
 *
 * One `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` against `student_id_counters`
 * (tagged `$queryRaw`, parameterised). Concurrent callers queue on the row lock, so IDs are
 * unique and contiguous, and, because this runs inside the caller's transaction, a rollback
 * also rolls the counter back (no gaps). Never use COUNT(*) + 1: it races, and it repeats
 * IDs after a record is deleted.
 */
export async function allocateStudentId(tx: Tx, academicYear: number): Promise<string> {
  const rows = await tx.$queryRaw<{ last_sequence: number }[]>`
    INSERT INTO student_id_counters (id, academic_year, last_sequence, is_active, created_at, updated_at)
    VALUES (gen_random_uuid()::text, ${academicYear}::int, 1, true,
            now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC')
    ON CONFLICT (academic_year) DO UPDATE SET
      last_sequence = student_id_counters.last_sequence + 1,
      updated_at = now() AT TIME ZONE 'UTC'
    RETURNING last_sequence`;
  return formatStudentId(academicYear, rows[0].last_sequence);
}

/** The ID the next approval WOULD receive. A preview only; nothing is reserved. */
export async function peekNextStudentId(tx: Tx, academicYear: number): Promise<string> {
  const row = await tx.studentIdCounter.findUnique({
    where: { academic_year: academicYear },
    select: { last_sequence: true },
  });
  return formatStudentId(academicYear, (row?.last_sequence ?? 0) + 1);
}

/**
 * Gives an existing student record its Student ID and its programme fee account.
 * Used when staff approve a self-registration (and later by staff-initiated enrolment).
 * Must run inside a transaction: either the student gets both or neither.
 * Safe to re-run: an existing ID or fee account is kept, never duplicated.
 */
export async function activateStudentRecord(
  tx: Tx,
  input: { student_ref_id: string; actor_id: string; now?: Date },
): Promise<{ student_id: string }> {
  const student = await tx.student.findUniqueOrThrow({
    where: { id: input.student_ref_id },
    select: {
      id: true,
      student_id: true,
      academic_year: true,
      programme: { select: { tuition_fee: true } },
      fee_account: { select: { id: true } },
    },
  });

  const student_id = student.student_id ?? (await allocateStudentId(tx, student.academic_year));
  if (!student.student_id) {
    await tx.student.update({
      where: { id: student.id },
      data: { student_id, updated_by: input.actor_id },
    });
  }

  if (!student.fee_account) {
    await tx.feeAccount.create({
      data: {
        student_ref_id: student.id,
        total_amount: student.programme.tuition_fee,
        due_date: feeDueDate(input.now ?? new Date()),
        created_by: input.actor_id,
        updated_by: input.actor_id,
      },
    });
  }
  return { student_id };
}
