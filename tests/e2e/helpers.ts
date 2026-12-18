import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

function pool() {
  const url = new URL(process.env.DATABASE_URL!);
  url.search = ""; // drop Prisma-only params such as ?schema=public
  return new pg.Pool({ connectionString: url.toString(), max: 1 });
}

async function withDb<T>(fn: (p: pg.Pool) => Promise<T>): Promise<T> {
  const p = pool();
  try {
    return await fn(p);
  } finally {
    await p.end();
  }
}

/** Test-only reset hook: clears the rate-limit table so seeded logins are never blocked. */
export async function resetRateLimits() {
  await withDb((p) => p.query("DELETE FROM rate_limits"));
}

/** Removes users created by a spec, plus everything hanging off their student records (no cascade). */
export async function deleteUsersByEmailPrefix(prefix: string) {
  await withDb(async (p) => {
    const like = `${prefix}%`;
    const sub = "SELECT s.id FROM students s JOIN users u ON u.id = s.user_id WHERE u.email LIKE $1";
    await p.query(`DELETE FROM grades WHERE student_ref_id IN (${sub})`, [like]);
    await p.query(`DELETE FROM submissions WHERE student_ref_id IN (${sub})`, [like]);
    await p.query(`DELETE FROM payments WHERE fee_account_id IN (SELECT id FROM fee_accounts WHERE student_ref_id IN (${sub}))`, [like]);
    await p.query(`DELETE FROM fee_accounts WHERE student_ref_id IN (${sub})`, [like]);
    await p.query("DELETE FROM students WHERE user_id IN (SELECT id FROM users WHERE email LIKE $1)", [like]);
    await p.query("DELETE FROM users WHERE email LIKE $1", [like]);
  });
}

export const APPLICANT_PASSWORD = "Applicant#2026";

/** Inserts a self-registered applicant directly (fast), as if they had used /register. */
export async function createApplicant(opts: {
  email: string;
  full_name: string;
  status?: "PENDING" | "REJECTED";
  programme_code?: string;
  /** Seconds to subtract from now so queue order is deterministic. */
  age_seconds?: number;
}) {
  await withDb(async (p) => {
    const prog = await p.query("SELECT id FROM programmes WHERE code = $1", [opts.programme_code ?? "BSC-CS"]);
    const hash = bcrypt.hashSync(APPLICANT_PASSWORD, 4);
    const created = `(now() AT TIME ZONE 'UTC') - ($4::int * interval '1 second')`;
    const user = await p.query(
      `INSERT INTO users (id, email, password_hash, role, account_status, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, 'STUDENT', $3::"AccountStatus", true, ${created}, now() AT TIME ZONE 'UTC')
       RETURNING id`,
      [opts.email, hash, opts.status ?? "PENDING", opts.age_seconds ?? 0],
    );
    await p.query(
      `INSERT INTO students (id, user_id, programme_id, full_name, date_of_birth, academic_year, enrolment_status, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, $3, '2003-08-14', 2026, 'ENROLLED', true, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC')`,
      [user.rows[0].id, prog.rows[0].id, opts.full_name],
    );
  });
}

export const DEMO = {
  staff: { id: "staff@registry.edu", pw: "RegistryAdmin!2026" },
  student: { id: "SMS-2026-0001", pw: "StudentPortal!2026" },
  pending: { id: "unapproved@student.edu", pw: "PendingReview!2026" },
  rejected: { id: "rejected@student.edu", pw: "PendingReview!2026" },
};

/** Inserts an assessment directly (there is no UI for it yet). Returns its id. */
export async function createAssessment(opts: { title: string; module: string; programme_code?: string; deadline_days: number }) {
  return withDb(async (p) => {
    const prog = await p.query("SELECT id FROM programmes WHERE code = $1", [opts.programme_code ?? "BSC-CS"]);
    const r = await p.query(
      `INSERT INTO assessments (id, programme_id, title, module, deadline, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, $3, now() AT TIME ZONE 'UTC' + ($4::int * interval '1 day'), true,
               now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC') RETURNING id`,
      [prog.rows[0].id, opts.title, opts.module, opts.deadline_days],
    );
    return r.rows[0].id as string;
  });
}

const uploadDir = () => path.resolve(process.env.UPLOAD_DIR || "./uploads");

/** Inserts a submission for an approved student (by SMS ID) with a REAL file on disk. Returns the submission id. */
export async function createSubmission(opts: {
  student_id: string;
  assessment_id: string;
  file_name: string;
  content?: string;
  is_late?: boolean;
  /** Minutes after the assessment deadline (negative = before). */
  minutes_after_deadline?: number;
}) {
  const stored = `${randomUUID()}.pdf`;
  mkdirSync(uploadDir(), { recursive: true });
  writeFileSync(path.join(uploadDir(), stored), `%PDF-1.7\n${opts.content ?? "e2e submission"}\n%%EOF`);
  return withDb(async (p) => {
    const r = await p.query(
      `INSERT INTO submissions (id, student_ref_id, assessment_id, file_name, stored_path, submitted_at, is_late, is_active, created_at, updated_at)
       SELECT gen_random_uuid()::text, s.id, a.id, $3, $4, a.deadline + ($5::int * interval '1 minute'), $6, true,
              now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC'
       FROM students s, assessments a WHERE s.student_id = $1 AND a.id = $2 RETURNING id`,
      [opts.student_id, opts.assessment_id, opts.file_name, stored, opts.minutes_after_deadline ?? -60, opts.is_late ?? false],
    );
    return r.rows[0].id as string;
  });
}

export async function deleteAssessmentsByTitlePrefix(prefix: string) {
  await withDb(async (p) => {
    const files = await p.query(
      "SELECT stored_path FROM submissions WHERE assessment_id IN (SELECT id FROM assessments WHERE title LIKE $1)",
      [`${prefix}%`],
    );
    for (const f of files.rows) rmSync(path.join(uploadDir(), f.stored_path), { force: true });
    await p.query("DELETE FROM grades WHERE assessment_id IN (SELECT id FROM assessments WHERE title LIKE $1)", [`${prefix}%`]);
    await p.query("DELETE FROM submissions WHERE assessment_id IN (SELECT id FROM assessments WHERE title LIKE $1)", [`${prefix}%`]);
    await p.query("DELETE FROM assessments WHERE title LIKE $1", [`${prefix}%`]);
  });
}

/** Inserts an approved, ACTIVE student directly (no fee account), with a fixed Student ID. */
export async function createActiveStudent(opts: { email: string; full_name: string; student_id: string; programme_code?: string }) {
  await withDb(async (p) => {
    const prog = await p.query("SELECT id FROM programmes WHERE code = $1", [opts.programme_code ?? "BSC-CS"]);
    const hash = bcrypt.hashSync(APPLICANT_PASSWORD, 4);
    const u = await p.query(
      `INSERT INTO users (id, email, password_hash, role, account_status, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, 'STUDENT', 'ACTIVE', true, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC') RETURNING id`,
      [opts.email, hash],
    );
    await p.query(
      `INSERT INTO students (id, student_id, user_id, programme_id, full_name, date_of_birth, academic_year, enrolment_status, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, $3, $4, '2003-08-14', 2099, 'ENROLLED', true, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC')`,
      [opts.student_id, u.rows[0].id, prog.rows[0].id, opts.full_name],
    );
  });
}

/** Inserts (or replaces) a grade for an approved student (by SMS ID). */
export async function createGrade(opts: { student_id: string; assessment_id: string; score: number; is_published: boolean; withhold_reason?: string }) {
  await withDb(async (p) => {
    const cls = opts.score >= 70 ? "DISTINCTION" : opts.score >= 60 ? "MERIT" : opts.score >= 40 ? "PASS" : "FAIL";
    await p.query(
      `INSERT INTO grades (id, student_ref_id, assessment_id, score, classification, is_published, withhold_reason, is_active, created_at, updated_at)
       SELECT gen_random_uuid()::text, s.id, $2, $3, $4::"GradeClassification", $5, $6, true, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC'
       FROM students s WHERE s.student_id = $1
       ON CONFLICT (student_ref_id, assessment_id) DO UPDATE SET score = EXCLUDED.score, classification = EXCLUDED.classification,
         is_published = EXCLUDED.is_published, withhold_reason = EXCLUDED.withhold_reason, updated_at = now() AT TIME ZONE 'UTC'`,
      [opts.student_id, opts.assessment_id, opts.score, cls, opts.is_published, opts.withhold_reason ?? null],
    );
  });
}
