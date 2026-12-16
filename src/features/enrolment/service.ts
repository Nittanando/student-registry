import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { feeDueDate } from "@/features/fees/domain";
import { hashPassword } from "@/features/auth/service";
import { prisma } from "@/shared/lib/prisma";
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

// ───────────── Staff-initiated enrolment and record maintenance ─────────────

export type EnrolResult =
  | { ok: true; student_ref_id: string; student_id: string }
  | { ok: false; reason: "email_taken" | "invalid_programme" };

const isUniqueViolation = (e: unknown) =>
  typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002";

/**
 * Staff create a student directly: the account is immediately ACTIVE, gets the next Student ID
 * and the programme fee account, all in one transaction (nothing half-created on failure).
 */
export async function enrolStudent(
  input: {
    full_name: string;
    email: string;
    date_of_birth: Date;
    academic_year: number;
    programme_id: string;
    password: string;
    actor_id: string;
  },
  now: Date = new Date(),
): Promise<EnrolResult> {
  const programme = await prisma.programme.findFirst({
    where: { id: input.programme_id, is_active: true },
    select: { id: true },
  });
  if (!programme) return { ok: false, reason: "invalid_programme" };

  const password_hash = await hashPassword(input.password);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          password_hash,
          role: "STUDENT",
          account_status: "ACTIVE",
          created_by: input.actor_id,
          updated_by: input.actor_id,
          student: {
            create: {
              full_name: input.full_name,
              date_of_birth: input.date_of_birth,
              academic_year: input.academic_year,
              programme_id: input.programme_id,
              created_by: input.actor_id,
              updated_by: input.actor_id,
            },
          },
        },
        select: { student: { select: { id: true } } },
      });
      const student_ref_id = user.student!.id;
      const { student_id } = await activateStudentRecord(tx, { student_ref_id, actor_id: input.actor_id, now });
      return { ok: true as const, student_ref_id, student_id };
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: "email_taken" };
    throw e;
  }
}

export type UpdateResult = { ok: true } | { ok: false; reason: "not_found" | "email_taken" };

/** Edits name, date of birth and email. Never touches programme, year, ID or fees. */
export async function updateStudentRecord(input: {
  id: string;
  full_name: string;
  email: string;
  date_of_birth: Date;
  actor_id: string;
}): Promise<UpdateResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const s = await tx.student.findFirst({
        where: { id: input.id, is_active: true, user: { role: "STUDENT", account_status: "ACTIVE" } },
        select: { id: true, user_id: true },
      });
      if (!s) return { ok: false as const, reason: "not_found" as const };
      await tx.user.update({ where: { id: s.user_id }, data: { email: input.email, updated_by: input.actor_id } });
      await tx.student.update({
        where: { id: s.id },
        data: { full_name: input.full_name, date_of_birth: input.date_of_birth, updated_by: input.actor_id },
      });
      return { ok: true as const };
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: "email_taken" };
    throw e;
  }
}

/** Moves an approved student between ENROLLED / DEFERRED / WITHDRAWN / COMPLETED. */
export async function setEnrolmentStatus(input: {
  id: string;
  enrolment_status: "ENROLLED" | "DEFERRED" | "WITHDRAWN" | "COMPLETED";
  actor_id: string;
}): Promise<{ ok: boolean }> {
  const r = await prisma.student.updateMany({
    where: { id: input.id, is_active: true, user: { role: "STUDENT", account_status: "ACTIVE" } },
    data: { enrolment_status: input.enrolment_status, updated_by: input.actor_id },
  });
  return { ok: r.count === 1 };
}
