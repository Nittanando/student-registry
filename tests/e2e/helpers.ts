import bcrypt from "bcryptjs";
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

export async function deleteAssessmentsByTitlePrefix(prefix: string) {
  await withDb(async (p) => {
    await p.query("DELETE FROM submissions WHERE assessment_id IN (SELECT id FROM assessments WHERE title LIKE $1)", [`${prefix}%`]);
    await p.query("DELETE FROM assessments WHERE title LIKE $1", [`${prefix}%`]);
  });
}
