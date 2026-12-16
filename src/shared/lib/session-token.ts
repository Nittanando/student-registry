import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";

/** Framework-free JWT helpers (no Next.js imports, so they are unit-testable). */

export const SESSION_COOKIE = "sms_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

const payloadSchema = z.object({
  user_id: z.string().min(1),
  role: z.enum(["STAFF", "STUDENT"]),
});

export type SessionPayload = z.infer<typeof payloadSchema>;

function keyFrom(secret: string): Uint8Array {
  if (secret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters");
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  payload: SessionPayload,
  secret: string,
  ttlSeconds: number = SESSION_TTL_SECONDS,
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(keyFrom(secret));
}

/** Returns the payload for a valid, unexpired token; otherwise null. */
export async function verifySessionToken(
  token: string | undefined,
  secret: string,
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, keyFrom(secret), { algorithms: ["HS256"] });
    const parsed = payloadSchema.safeParse(payload);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
