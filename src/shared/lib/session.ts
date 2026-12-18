import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/shared/lib/prisma";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "@/shared/lib/session-token";

type Role = SessionPayload["role"];

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

export async function createSession(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload, secret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * The signed-in user, re-read from the database on every request (deduplicated
 * per render pass). A valid cookie is not enough: the account must still exist,
 * be active, and have `account_status = ACTIVE`, so revoking an account takes
 * effect immediately. Never selects `password_hash`.
 */
export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token, secret());
  if (!session) return null;

  const user = await prisma.user.findFirst({
    where: { id: session.user_id, is_active: true, account_status: "ACTIVE" },
    select: {
      id: true,
      email: true,
      role: true,
      student: {
        select: {
          id: true,
          student_id: true,
          full_name: true,
          programme_id: true,
          enrolment_status: true,
        },
      },
    },
  });
  // The role inside the token must still match the database.
  if (!user || user.role !== session.role) return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/**
 * Per-page / per-action guard. Layouts are shells only and do NOT protect
 * anything, so every page, Server Action and Route Handler calls one of these.
 */
export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== role) redirect(user.role === "STAFF" ? "/staff" : "/student");
  return user;
}

export const requireStaff = () => requireRole("STAFF");

/** Student guard; also guarantees the user has a linked, approved student record. */
export async function requireStudent(): Promise<CurrentUser & { student: NonNullable<CurrentUser["student"]> }> {
  const user = await requireRole("STUDENT");
  if (!user.student) redirect("/login");
  return user as CurrentUser & { student: NonNullable<CurrentUser["student"]> };
}
