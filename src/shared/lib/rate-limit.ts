import "server-only";
import { prisma } from "@/shared/lib/prisma";

/**
 * Postgres-backed fixed-window rate limiter (works across multiple instances).
 *
 * Each key is updated with ONE atomic INSERT ... ON CONFLICT DO UPDATE through the
 * tagged `$queryRaw` template (parameterised; never the *Unsafe variants), so concurrent
 * attempts cannot slip past the limit. Prisma `upsert` is deliberately not used.
 *
 * Keys are namespaced, e.g. `login:ip:<ip>`, `login:email:<email>`.
 * `window_start` is a timestamp WITHOUT time zone holding UTC, so every comparison
 * uses `now() AT TIME ZONE 'UTC'`.
 */

export const RATE_LIMIT_MAX = 10;
export const RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export interface RateLimitResult {
  allowed: boolean;
  attempts: number;
  retry_after_seconds: number;
}

export interface RateLimitOptions {
  max?: number;
  window_seconds?: number;
}

export function rateLimitKey(scope: "login" | "register", kind: "ip" | "email", value: string): string {
  return `${scope}:${kind}:${value.trim().toLowerCase()}`;
}

/** Best-effort client IP. Only trustworthy behind a proxy that overwrites x-forwarded-for. */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Records one attempt for `key` and reports whether it is still within the limit. */
export async function hitRateLimit(
  key: string,
  { max = RATE_LIMIT_MAX, window_seconds = RATE_LIMIT_WINDOW_SECONDS }: RateLimitOptions = {},
): Promise<RateLimitResult> {
  // Opportunistic cleanup of long-expired windows (indexed on window_start).
  await prisma.$executeRaw`
    DELETE FROM rate_limits
    WHERE window_start < (now() AT TIME ZONE 'UTC') - (${window_seconds * 2}::int * interval '1 second')`;

  const rows = await prisma.$queryRaw<{ attempts: number; retry_after: number }[]>`
    INSERT INTO rate_limits ("key", attempts, window_start)
    VALUES (${key}, 1, now() AT TIME ZONE 'UTC')
    ON CONFLICT ("key") DO UPDATE SET
      attempts = CASE
        WHEN rate_limits.window_start < (now() AT TIME ZONE 'UTC') - (${window_seconds}::int * interval '1 second')
        THEN 1 ELSE rate_limits.attempts + 1 END,
      window_start = CASE
        WHEN rate_limits.window_start < (now() AT TIME ZONE 'UTC') - (${window_seconds}::int * interval '1 second')
        THEN now() AT TIME ZONE 'UTC' ELSE rate_limits.window_start END
    RETURNING
      attempts,
      GREATEST(0, CEIL(EXTRACT(EPOCH FROM (
        window_start + (${window_seconds}::int * interval '1 second') - (now() AT TIME ZONE 'UTC')
      ))))::int AS retry_after`;

  const row = rows[0];
  return {
    allowed: row.attempts <= max,
    attempts: row.attempts,
    retry_after_seconds: row.retry_after,
  };
}

/** Clears one key (e.g. the email key after a successful login). */
export async function clearRateLimit(key: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM rate_limits WHERE "key" = ${key}`;
}

/** Test-only reset hook: refuses to run in production. */
export async function resetAllRateLimitsForTests(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("resetAllRateLimitsForTests is not available in production");
  }
  await prisma.$executeRaw`DELETE FROM rate_limits`;
}
