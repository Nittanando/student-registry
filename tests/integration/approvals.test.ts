import bcrypt from "bcryptjs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  countApplicationsByStatus,
  getApplication,
  listApplications,
} from "@/features/auth/approvals-queries";
import { approveRegistration, rejectRegistration } from "@/features/auth/approvals-service";
import { approvalsQuerySchema } from "@/features/auth/schema";
import { attemptLogin } from "@/features/auth/service";
import { peekNextStudentId } from "@/features/enrolment/service";
import { prisma } from "@/shared/lib/prisma";
import { resetAllRateLimitsForTests } from "@/shared/lib/rate-limit";

const run = Date.now().toString(36);
const PASSWORD = "CorrectHorse9!";
const FEE = "7250.00";
// An isolated academic year so the counter never collides with seed data or other tests.
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const NOW = new Date("2026-12-14T17:45:00Z");

let programmeId = "";
let otherProgrammeId = "";
let staffId = "";
const email = (n: string) => `test-${run}-${n}@example.com`;
const sid = (seq: number) => `SMS-${YEAR}-${String(seq).padStart(4, "0")}`;

async function makeApplicant(
  name: string,
  opts: { status?: "PENDING" | "REJECTED" | "ACTIVE"; programme?: string; role?: "STUDENT" | "STAFF"; is_active?: boolean } = {},
) {
  return prisma.user.create({
    data: {
      email: email(name),
      password_hash: bcrypt.hashSync(PASSWORD, 4),
      role: opts.role ?? "STUDENT",
      account_status: opts.status ?? "PENDING",
      is_active: opts.is_active ?? true,
      student: {
        create: {
          full_name: `Applicant ${name}`,
          date_of_birth: new Date("2003-01-01T00:00:00Z"),
          academic_year: YEAR,
          programme_id: opts.programme ?? programmeId,
        },
      },
    },
    include: { student: true },
  });
}

beforeAll(async () => {
  programmeId = (await prisma.programme.create({ data: { code: `A-${run}`, name: "Approval Test", tuition_fee: FEE } })).id;
  otherProgrammeId = (await prisma.programme.create({ data: { code: `B-${run}`, name: "Other Test", tuition_fee: "1.00" } })).id;
  staffId = (
    await prisma.user.create({
      data: { email: email("staff"), password_hash: bcrypt.hashSync(PASSWORD, 4), role: "STAFF", account_status: "ACTIVE" },
    })
  ).id;
});

beforeEach(async () => {
  await resetAllRateLimitsForTests();
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { startsWith: `test-${run}-` } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const students = await prisma.student.findMany({ where: { user_id: { in: ids } }, select: { id: true } });
  const sids = students.map((s) => s.id);
  await prisma.payment.deleteMany({ where: { fee_account: { student_ref_id: { in: sids } } } });
  await prisma.feeAccount.deleteMany({ where: { student_ref_id: { in: sids } } });
  await prisma.student.deleteMany({ where: { id: { in: sids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.studentIdCounter.deleteMany({ where: { academic_year: YEAR } });
  await prisma.programme.deleteMany({ where: { id: { in: [programmeId, otherProgrammeId] } } });
  await resetAllRateLimitsForTests();
  await prisma.$disconnect();
});

describe("approveRegistration", () => {
  it("assigns the next Student ID, creates the fee account and activates the user", async () => {
    const a = await makeApplicant("first");
    await prisma.user.update({ where: { id: a.id }, data: { rejection_reason: "old reason" } });

    const r = await approveRegistration({ user_id: a.id, actor_id: staffId, now: NOW });
    expect(r).toEqual({ ok: true, student_id: sid(1) });

    const u = await prisma.user.findUniqueOrThrow({
      where: { id: a.id },
      include: { student: { include: { fee_account: true } } },
    });
    expect(u).toMatchObject({ account_status: "ACTIVE", rejection_reason: null, updated_by: staffId });
    expect(u.student?.student_id).toBe(sid(1));
    expect(u.student?.updated_by).toBe(staffId);
    expect(u.student?.fee_account?.total_amount.toString()).toBe("7250");
    expect(u.student?.fee_account?.due_date.toISOString()).toBe("2027-01-13T00:00:00.000Z");
    expect(u.student?.fee_account?.created_by).toBe(staffId);
    expect((await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence).toBe(1);

    // They can now sign in with the new Student ID.
    expect(await attemptLogin({ identifier: sid(1).toLowerCase(), password: PASSWORD, ip: "192.0.2.1" })).toMatchObject({
      ok: true,
      role: "STUDENT",
    });
  });

  it("continues the sequence", async () => {
    const a = await makeApplicant("second");
    expect(await approveRegistration({ user_id: a.id, actor_id: staffId, now: NOW })).toEqual({ ok: true, student_id: sid(2) });
  });

  it("never reuses an ID, even after a student record is deleted (no COUNT+1)", async () => {
    const gone = await makeApplicant("gone");
    const r = await approveRegistration({ user_id: gone.id, actor_id: staffId, now: NOW });
    expect(r).toEqual({ ok: true, student_id: sid(3) });
    await prisma.feeAccount.deleteMany({ where: { student_ref_id: gone.student!.id } });
    await prisma.student.delete({ where: { id: gone.student!.id } });
    await prisma.user.delete({ where: { id: gone.id } });

    const next = await makeApplicant("after-gone");
    expect(await approveRegistration({ user_id: next.id, actor_id: staffId, now: NOW })).toEqual({ ok: true, student_id: sid(4) });
  });

  it("issues unique, contiguous IDs when many are approved at the same time", async () => {
    const people = await Promise.all(Array.from({ length: 12 }, (_, i) => makeApplicant(`par${i}`)));
    const results = await Promise.all(people.map((p) => approveRegistration({ user_id: p.id, actor_id: staffId, now: NOW })));

    expect(results.every((r) => r.ok)).toBe(true);
    const ids = results.map((r) => (r.ok ? r.student_id : ""));
    expect(new Set(ids).size).toBe(12);
    const seqs = ids.map((i) => Number(i.split("-")[2])).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 12 }, (_, i) => 5 + i)); // contiguous, no gaps
  });

  it("lets exactly one of two simultaneous approvals of the same applicant win", async () => {
    const a = await makeApplicant("race");
    const before = (await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence;

    const results = await Promise.all([
      approveRegistration({ user_id: a.id, actor_id: staffId, now: NOW }),
      approveRegistration({ user_id: a.id, actor_id: staffId, now: NOW }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "not_actionable" }]);

    const after = (await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence;
    expect(after).toBe(before + 1); // only one ID consumed
    expect(await prisma.feeAccount.count({ where: { student_ref_id: a.student!.id } })).toBe(1);
  });

  it("refuses applicants that are not actionable and consumes no ID", async () => {
    const before = (await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence;
    const active = await makeApplicant("already-active", { status: "ACTIVE" });
    const inactive = await makeApplicant("inactive", { is_active: false });
    const results = await Promise.all([
      approveRegistration({ user_id: active.id, actor_id: staffId, now: NOW }),
      approveRegistration({ user_id: inactive.id, actor_id: staffId, now: NOW }),
      approveRegistration({ user_id: staffId, actor_id: staffId, now: NOW }), // a staff user
      approveRegistration({ user_id: "does-not-exist", actor_id: staffId, now: NOW }),
    ]);
    expect(results).toEqual(Array(4).fill({ ok: false, reason: "not_actionable" }));
    expect((await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence).toBe(before);
  });
});

describe("rejectRegistration", () => {
  it("rejects a pending applicant, storing the reason, and blocks their login", async () => {
    const a = await makeApplicant("rej1");
    expect(await rejectRegistration({ user_id: a.id, actor_id: staffId, reason: "  Documents unclear  " })).toEqual({ ok: true });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: a.id } });
    expect(u).toMatchObject({ account_status: "REJECTED", rejection_reason: "Documents unclear", updated_by: staffId });
    expect(await attemptLogin({ identifier: email("rej1"), password: PASSWORD, ip: "192.0.2.2" })).toEqual({
      ok: false,
      reason: "rejected",
    });
  });

  it("treats a blank reason as no reason", async () => {
    const a = await makeApplicant("rej2");
    await rejectRegistration({ user_id: a.id, actor_id: staffId, reason: "   " });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.id } })).rejection_reason).toBeNull();
  });

  it("only rejects PENDING applicants (not already rejected, not active)", async () => {
    const rejected = await makeApplicant("rej3", { status: "REJECTED" });
    const active = await makeApplicant("rej4", { status: "ACTIVE" });
    expect(await rejectRegistration({ user_id: rejected.id, actor_id: staffId })).toEqual({ ok: false, reason: "not_actionable" });
    expect(await rejectRegistration({ user_id: active.id, actor_id: staffId })).toEqual({ ok: false, reason: "not_actionable" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: active.id } })).account_status).toBe("ACTIVE");
  });

  it("a rejected applicant can be re-approved, which clears the reason and issues an ID", async () => {
    const a = await makeApplicant("rej5");
    await rejectRegistration({ user_id: a.id, actor_id: staffId, reason: "Mistake" });
    const r = await approveRegistration({ user_id: a.id, actor_id: staffId, now: NOW });
    expect(r.ok).toBe(true);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: a.id }, include: { student: { include: { fee_account: true } } } });
    expect(u).toMatchObject({ account_status: "ACTIVE", rejection_reason: null });
    expect(u.student?.student_id).toMatch(new RegExp(`^SMS-${YEAR}-\\d{4}$`));
    expect(u.student?.fee_account).not.toBeNull();
  });

  it("rejecting then approving the same applicant at once leaves a consistent state", async () => {
    const a = await makeApplicant("rej6");
    await Promise.all([
      rejectRegistration({ user_id: a.id, actor_id: staffId }),
      approveRegistration({ user_id: a.id, actor_id: staffId, now: NOW }),
    ]);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: a.id }, include: { student: { include: { fee_account: true } } } });
    // Either order is valid, but ACTIVE always comes with an ID and a fee account, and vice versa.
    if (u.account_status === "ACTIVE") {
      expect(u.student?.student_id).not.toBeNull();
      expect(u.student?.fee_account).not.toBeNull();
    } else {
      expect(u.account_status).toBe("REJECTED");
      expect(u.student?.student_id).toBeNull();
      expect(u.student?.fee_account).toBeNull();
    }
  });
});

describe("approval queue queries", () => {
  const q = (over: Record<string, string> = {}) => approvalsQuerySchema.parse({ search: `test-${run}-q`, ...over });

  beforeAll(async () => {
    for (let i = 0; i < 25; i++) {
      await makeApplicant(`q${String(i).padStart(2, "0")}`, { programme: i % 5 === 0 ? otherProgrammeId : programmeId });
    }
    await makeApplicant("q-rejected", { status: "REJECTED" });
  });

  it("paginates 1-indexed with the standard meta envelope", async () => {
    const p1 = await listApplications(q());
    expect(p1.meta).toEqual({ total_count: 25, page: 1, limit: 10, count: 10 });
    const p3 = await listApplications(q({ page: "3" }));
    expect(p3.meta).toEqual({ total_count: 25, page: 3, limit: 10, count: 5 });
    const beyond = await listApplications(q({ page: "9" }));
    expect(beyond.meta).toEqual({ total_count: 25, page: 9, limit: 10, count: 0 });
  });

  it("returns every applicant exactly once across pages, oldest first", async () => {
    const all = (await Promise.all([1, 2, 3].map((page) => listApplications(q({ page: String(page) }))))).flatMap((p) => p.data);
    expect(new Set(all.map((r) => r.user_id)).size).toBe(25);
    const times = all.map((r) => r.submitted_at.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("filters by programme, status and search, and respects limit", async () => {
    expect((await listApplications(q({ programme_id: otherProgrammeId }))).meta.total_count).toBe(5);
    expect((await listApplications(q({ account_status: "REJECTED" }))).data.map((r) => r.full_name)).toEqual(["Applicant q-rejected"]);
    expect((await listApplications(q({ search: email("q07").toUpperCase() }))).meta.total_count).toBe(1); // email, case-insensitive
    expect((await listApplications(q({ search: "Applicant q1" }))).meta.total_count).toBe(10); // name
    expect((await listApplications(q({ limit: "100" }))).meta.count).toBe(25);
  });

  it("never lists active students, staff or deactivated users", async () => {
    const all = await listApplications(q({ limit: "100", search: `test-${run}-` }));
    expect(all.data.every((r) => ["PENDING"].includes(r.account_status))).toBe(true);
    expect(all.data.some((r) => r.email === email("staff"))).toBe(false);
    expect(all.data.some((r) => r.email === email("already-active"))).toBe(false);
    expect(all.data.some((r) => r.email === email("inactive"))).toBe(false);
  });

  it("counts by status", async () => {
    const counts = await countApplicationsByStatus();
    expect(counts.PENDING).toBeGreaterThanOrEqual(25);
    expect(counts.REJECTED).toBeGreaterThanOrEqual(1);
  });

  it("getApplication previews the next ID without reserving it", async () => {
    const a = await makeApplicant("preview");
    const counter = await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } });
    const detail = await getApplication(a.id);
    expect(detail?.next_student_id).toBe(sid(counter.last_sequence + 1));
    expect(detail?.programme.tuition_fee).toBe("7250");
    expect(await peekNextStudentId(prisma, YEAR)).toBe(sid(counter.last_sequence + 1));
    expect((await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence).toBe(counter.last_sequence);
  });

  it("getApplication returns null for unknown, active and staff ids", async () => {
    expect(await getApplication("nope")).toBeNull();
    expect(await getApplication(staffId)).toBeNull();
    const active = await makeApplicant("det-active", { status: "ACTIVE" });
    expect(await getApplication(active.id)).toBeNull();
  });
});
