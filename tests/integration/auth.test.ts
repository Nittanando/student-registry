import bcrypt from "bcryptjs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { attemptLogin, registerStudent } from "@/features/auth/service";
import { prisma } from "@/shared/lib/prisma";
import { hitRateLimit, rateLimitKey, resetAllRateLimitsForTests } from "@/shared/lib/rate-limit";

const run = Date.now().toString(36);
const email = (n: string) => `test-${run}-${n}@example.com`;
const PASSWORD = "CorrectHorse9!";
let programme_id = "";
const year = new Date().getUTCMonth() >= 8 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1;

async function makeUser(
  name: string,
  opts: {
    status?: "ACTIVE" | "PENDING" | "REJECTED";
    role?: "STAFF" | "STUDENT";
    student_id?: string;
    is_active?: boolean;
  } = {},
) {
  const user = await prisma.user.create({
    data: {
      email: email(name),
      password_hash: bcrypt.hashSync(PASSWORD, 4),
      role: opts.role ?? "STUDENT",
      account_status: opts.status ?? "ACTIVE",
      is_active: opts.is_active ?? true,
      ...((opts.role ?? "STUDENT") === "STUDENT"
        ? {
            student: {
              create: {
                full_name: `Test ${name}`,
                date_of_birth: new Date("2003-01-01T00:00:00Z"),
                academic_year: year,
                programme_id,
                student_id: opts.student_id ?? null,
              },
            },
          }
        : {}),
    },
  });
  return user;
}

beforeAll(async () => {
  const p = await prisma.programme.create({
    data: { code: `T-${run}`, name: "Test Programme", tuition_fee: "1000.00" },
  });
  programme_id = p.id;
});

beforeEach(async () => {
  await resetAllRateLimitsForTests();
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { startsWith: `test-${run}-` } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.student.deleteMany({ where: { user_id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.programme.delete({ where: { id: programme_id } });
  await resetAllRateLimitsForTests();
  await prisma.$disconnect();
});

const reg = (n: string, over: Record<string, unknown> = {}) => ({
  full_name: "Reg Student",
  email: email(n),
  date_of_birth: new Date("2003-08-14T00:00:00Z"),
  academic_year: year,
  programme_id,
  password: PASSWORD,
  confirm_password: PASSWORD,
  ...over,
});

describe("registerStudent", () => {
  it("creates a PENDING student user with no Student ID and no fee account", async () => {
    expect(await registerStudent(reg("r1"), "198.51.100.1")).toEqual({ ok: true });
    const u = await prisma.user.findUniqueOrThrow({
      where: { email: email("r1") },
      include: { student: { include: { fee_account: true } } },
    });
    expect(u).toMatchObject({ role: "STUDENT", account_status: "PENDING", is_active: true });
    expect(u.password_hash).not.toContain(PASSWORD);
    expect(u.password_hash.startsWith("$2")).toBe(true);
    expect(u.student?.student_id).toBeNull();
    expect(u.student?.fee_account).toBeNull();
    expect(u.student?.enrolment_status).toBe("ENROLLED");
  });

  it("rejects a duplicate email", async () => {
    await registerStudent(reg("dup"), "198.51.100.2");
    expect(await registerStudent(reg("dup"), "198.51.100.2")).toMatchObject({ ok: false, reason: "email_taken" });
  });

  it("returns the 'not approved' result when a rejected email re-registers", async () => {
    await makeUser("rej", { status: "REJECTED" });
    expect(await registerStudent(reg("rej"), "198.51.100.3")).toMatchObject({ ok: false, reason: "rejected" });
  });

  it("rejects unknown programmes and out-of-range academic years", async () => {
    expect(await registerStudent(reg("p1", { programme_id: "nope" }), "198.51.100.4")).toMatchObject({
      reason: "invalid_programme",
    });
    expect(await registerStudent(reg("y1", { academic_year: year + 5 }), "198.51.100.4")).toMatchObject({
      reason: "invalid_year",
    });
  });

  it("rate limits registrations per IP (10 per window)", async () => {
    for (let i = 0; i < 10; i++) await registerStudent(reg(`rl${i}`, { programme_id: "nope" }), "198.51.100.9");
    const r = await registerStudent(reg("rl-final"), "198.51.100.9");
    expect(r).toMatchObject({ ok: false, reason: "rate_limited" });
    expect(r.ok === false && r.retry_after_seconds).toBeGreaterThan(0);
  });
});

describe("attemptLogin", () => {
  it("logs in an ACTIVE user by email and by Student ID (case-insensitive)", async () => {
    const sid = `SMS-${year}-9${Math.floor(100 + Math.random() * 899)}`;
    const u = await makeUser("l1", { student_id: sid });
    expect(await attemptLogin({ identifier: email("l1").toUpperCase(), password: PASSWORD, ip: "203.0.113.1" })).toEqual({
      ok: true,
      user_id: u.id,
      role: "STUDENT",
    });
    expect(await attemptLogin({ identifier: sid.toLowerCase(), password: PASSWORD, ip: "203.0.113.1" })).toMatchObject({
      ok: true,
      user_id: u.id,
    });
  });

  it("returns the staff role for staff users", async () => {
    await makeUser("staff", { role: "STAFF" });
    expect(await attemptLogin({ identifier: email("staff"), password: PASSWORD, ip: "203.0.113.2" })).toMatchObject({
      ok: true,
      role: "STAFF",
    });
  });

  it("gives the same generic result for unknown users and wrong passwords", async () => {
    await makeUser("l2");
    const unknown = await attemptLogin({ identifier: email("nobody"), password: PASSWORD, ip: "203.0.113.3" });
    const wrong = await attemptLogin({ identifier: email("l2"), password: "WrongPassword1", ip: "203.0.113.3" });
    expect(unknown).toEqual({ ok: false, reason: "invalid" });
    expect(wrong).toEqual({ ok: false, reason: "invalid" });
  });

  it("verifies the password BEFORE revealing account status", async () => {
    await makeUser("pend", { status: "PENDING" });
    await makeUser("rejd", { status: "REJECTED" });
    const ip = "203.0.113.4";
    expect(await attemptLogin({ identifier: email("pend"), password: "WrongPassword1", ip })).toEqual({ ok: false, reason: "invalid" });
    expect(await attemptLogin({ identifier: email("rejd"), password: "WrongPassword1", ip })).toEqual({ ok: false, reason: "invalid" });
    expect(await attemptLogin({ identifier: email("pend"), password: PASSWORD, ip })).toEqual({ ok: false, reason: "pending" });
    expect(await attemptLogin({ identifier: email("rejd"), password: PASSWORD, ip })).toEqual({ ok: false, reason: "rejected" });
  });

  it("treats a deactivated account as invalid", async () => {
    await makeUser("off", { is_active: false });
    expect(await attemptLogin({ identifier: email("off"), password: PASSWORD, ip: "203.0.113.5" })).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("locks out after 10 attempts per identifier, even with the right password", async () => {
    await makeUser("lock");
    for (let i = 0; i < 10; i++) {
      await attemptLogin({ identifier: email("lock"), password: "WrongPassword1", ip: `203.0.113.${50 + i}` });
    }
    const r = await attemptLogin({ identifier: email("lock"), password: PASSWORD, ip: "203.0.113.99" });
    expect(r).toMatchObject({ ok: false, reason: "rate_limited" });
  });

  it("locks out after 10 attempts per IP across different identifiers", async () => {
    for (let i = 0; i < 10; i++) {
      await attemptLogin({ identifier: email(`ghost${i}`), password: "x", ip: "203.0.113.200" });
    }
    expect(await attemptLogin({ identifier: email("ghost-final"), password: "x", ip: "203.0.113.200" })).toMatchObject({
      reason: "rate_limited",
    });
  });

  it("a successful login clears the identifier counter but not the IP counter", async () => {
    await makeUser("clear");
    for (let i = 0; i < 4; i++) {
      await attemptLogin({ identifier: email("clear"), password: "WrongPassword1", ip: "203.0.113.150" });
    }
    expect(await attemptLogin({ identifier: email("clear"), password: PASSWORD, ip: "203.0.113.150" })).toMatchObject({ ok: true });
    const idHit = await hitRateLimit(rateLimitKey("login", "email", email("clear")));
    const ipHit = await hitRateLimit(rateLimitKey("login", "ip", "203.0.113.150"));
    expect(idHit.attempts).toBe(1); // cleared, then this hit
    expect(ipHit.attempts).toBe(6); // 4 wrong + 1 success + this hit
  });
});
