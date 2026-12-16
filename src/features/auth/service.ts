import "server-only";
import bcrypt from "bcryptjs";
import { prisma } from "@/shared/lib/prisma";
import { clearRateLimit, hitRateLimit, rateLimitKey } from "@/shared/lib/rate-limit";
import { parseIdentifier, selectableAcademicYears } from "./domain";
import type { RegisterInput } from "./schema";

const BCRYPT_COST = 12;
/** Compared against when the user does not exist, so timing does not reveal accounts. */
const DUMMY_HASH = "$2b$12$uaqo/qh.hs9P34uSkxRJT./dO.8BgUwKiqHMc1JJTlsHX2PE2Yk3e";

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST);

export type LoginResult =
  | { ok: true; user_id: string; role: "STAFF" | "STUDENT" }
  | {
      ok: false;
      reason: "invalid" | "pending" | "rejected" | "rate_limited";
      retry_after_seconds?: number;
    };

/**
 * Order matters for privacy: rate limit -> look up -> verify the password ->
 * ONLY THEN look at account_status. A wrong password never reveals whether an
 * account is pending or rejected.
 *
 * Rate limit keys: per IP and per identifier (email or Student ID, lower-cased).
 * Every attempt counts; a successful login clears only the identifier key.
 */
export async function attemptLogin(input: {
  identifier: string;
  password: string;
  ip: string;
}): Promise<LoginResult> {
  const id = parseIdentifier(input.identifier);
  const ipKey = rateLimitKey("login", "ip", input.ip);
  const idKey = rateLimitKey("login", "email", id.value);

  const [byIp, byId] = await Promise.all([hitRateLimit(ipKey), hitRateLimit(idKey)]);
  if (!byIp.allowed || !byId.allowed) {
    return {
      ok: false,
      reason: "rate_limited",
      retry_after_seconds: Math.max(
        byIp.allowed ? 0 : byIp.retry_after_seconds,
        byId.allowed ? 0 : byId.retry_after_seconds,
      ),
    };
  }

  const user = await prisma.user.findFirst({
    where: id.kind === "email" ? { email: id.value } : { student: { student_id: id.value } },
    select: { id: true, role: true, password_hash: true, account_status: true, is_active: true },
  });

  const passwordOk = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !passwordOk || !user.is_active) return { ok: false, reason: "invalid" };

  if (user.account_status === "PENDING") return { ok: false, reason: "pending" };
  if (user.account_status === "REJECTED") return { ok: false, reason: "rejected" };

  await clearRateLimit(idKey);
  return { ok: true, user_id: user.id, role: user.role };
}

export type RegisterResult =
  | { ok: true }
  | {
      ok: false;
      reason: "rate_limited" | "email_taken" | "rejected" | "invalid_programme" | "invalid_year";
      retry_after_seconds?: number;
    };

/**
 * Self-registration. Creates a PENDING user with a linked student row but NO
 * Student ID and NO fee account: both are generated only when staff approve,
 * so unverified sign-ups never consume sequential IDs or clutter the fee ledger.
 */
export async function registerStudent(
  input: RegisterInput,
  ip: string,
  now: Date = new Date(),
): Promise<RegisterResult> {
  const [byIp, byEmail] = await Promise.all([
    hitRateLimit(rateLimitKey("register", "ip", ip)),
    hitRateLimit(rateLimitKey("register", "email", input.email)),
  ]);
  if (!byIp.allowed || !byEmail.allowed) {
    return {
      ok: false,
      reason: "rate_limited",
      retry_after_seconds: Math.max(
        byIp.allowed ? 0 : byIp.retry_after_seconds,
        byEmail.allowed ? 0 : byEmail.retry_after_seconds,
      ),
    };
  }

  if (!selectableAcademicYears(now).includes(input.academic_year)) {
    return { ok: false, reason: "invalid_year" };
  }

  const programme = await prisma.programme.findFirst({
    where: { id: input.programme_id, is_active: true },
    select: { id: true },
  });
  if (!programme) return { ok: false, reason: "invalid_programme" };

  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { account_status: true },
  });
  if (existing) {
    return { ok: false, reason: existing.account_status === "REJECTED" ? "rejected" : "email_taken" };
  }

  const password_hash = await hashPassword(input.password);
  try {
    await prisma.user.create({
      data: {
        email: input.email,
        password_hash,
        role: "STUDENT",
        account_status: "PENDING",
        student: {
          create: {
            full_name: input.full_name,
            date_of_birth: input.date_of_birth,
            academic_year: input.academic_year,
            programme_id: programme.id,
            enrolment_status: "ENROLLED",
          },
        },
      },
    });
  } catch (error) {
    // Lost a race against a concurrent registration with the same email.
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { ok: false, reason: "email_taken" };
    }
    throw error;
  }
  return { ok: true };
}
