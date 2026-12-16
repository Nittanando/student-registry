import pg from "pg";

function pool() {
  const url = new URL(process.env.DATABASE_URL!);
  url.search = ""; // drop Prisma-only params such as ?schema=public
  return new pg.Pool({ connectionString: url.toString(), max: 1 });
}

/** Test-only reset hook: clears the rate-limit table so seeded logins are never blocked. */
export async function resetRateLimits() {
  const p = pool();
  try {
    await p.query("DELETE FROM rate_limits");
  } finally {
    await p.end();
  }
}

/** Removes users created by a spec (students first: no cascade). */
export async function deleteUsersByEmailPrefix(prefix: string) {
  const p = pool();
  try {
    await p.query(
      "DELETE FROM students WHERE user_id IN (SELECT id FROM users WHERE email LIKE $1)",
      [`${prefix}%`],
    );
    await p.query("DELETE FROM users WHERE email LIKE $1", [`${prefix}%`]);
  } finally {
    await p.end();
  }
}

export const DEMO = {
  staff: { id: "staff@registry.edu", pw: "RegistryAdmin!2026" },
  student: { id: "SMS-2026-0001", pw: "StudentPortal!2026" },
  pending: { id: "unapproved@student.edu", pw: "PendingReview!2026" },
  rejected: { id: "rejected@student.edu", pw: "PendingReview!2026" },
};
