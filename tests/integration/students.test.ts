import bcrypt from "bcryptjs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { attemptLogin } from "@/features/auth/service";
import { getDirectorySummary, getStudent, listStudents } from "@/features/enrolment/queries";
import { studentsQuerySchema } from "@/features/enrolment/schema";
import { enrolStudent, setEnrolmentStatus, updateStudentRecord } from "@/features/enrolment/service";
import { prisma } from "@/shared/lib/prisma";
import { resetAllRateLimitsForTests } from "@/shared/lib/rate-limit";

const run = Date.now().toString(36);
const PASSWORD = "CorrectHorse9!";
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const NOW = new Date("2026-12-14T17:45:00Z");
const email = (n: string) => `test-${run}-${n}@example.com`;
const q = (over: Record<string, string> = {}) => studentsQuerySchema.parse({ search: `test-${run}-`, ...over });
const sid = (n: number) => `SMS-${YEAR}-${String(n).padStart(4, "0")}`;

let programmeId = "";
let otherProgrammeId = "";
let staffId = "";

const enrol = (name: string, over: Partial<Parameters<typeof enrolStudent>[0]> = {}) =>
  enrolStudent(
    {
      full_name: `Student ${name}`,
      email: email(name),
      date_of_birth: new Date("2003-05-01T00:00:00Z"),
      academic_year: YEAR,
      programme_id: programmeId,
      password: PASSWORD,
      actor_id: staffId,
      ...over,
    },
    NOW,
  );

beforeAll(async () => {
  programmeId = (await prisma.programme.create({ data: { code: `S-${run}`, name: "Students Test", tuition_fee: "9250.00" } })).id;
  otherProgrammeId = (await prisma.programme.create({ data: { code: `T-${run}`, name: "Other Test", tuition_fee: "100.00" } })).id;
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
  const ids = (await prisma.user.findMany({ where: { email: { startsWith: `test-${run}-` } }, select: { id: true } })).map((u) => u.id);
  const sids = (await prisma.student.findMany({ where: { user_id: { in: ids } }, select: { id: true } })).map((s) => s.id);
  await prisma.payment.deleteMany({ where: { fee_account: { student_ref_id: { in: sids } } } });
  await prisma.feeAccount.deleteMany({ where: { student_ref_id: { in: sids } } });
  await prisma.student.deleteMany({ where: { id: { in: sids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.studentIdCounter.deleteMany({ where: { academic_year: YEAR } });
  await prisma.programme.deleteMany({ where: { id: { in: [programmeId, otherProgrammeId] } } });
  await resetAllRateLimitsForTests();
  await prisma.$disconnect();
});

describe("enrolStudent", () => {
  it("creates an ACTIVE account with a Student ID and the programme fee, audited to the actor", async () => {
    const r = await enrol("one");
    expect(r).toMatchObject({ ok: true, student_id: sid(1) });
    const u = await prisma.user.findUniqueOrThrow({
      where: { email: email("one") },
      include: { student: { include: { fee_account: true } } },
    });
    expect(u).toMatchObject({ role: "STUDENT", account_status: "ACTIVE", created_by: staffId });
    expect(u.password_hash).not.toBe(PASSWORD);
    expect(u.student).toMatchObject({ student_id: sid(1), enrolment_status: "ENROLLED", created_by: staffId });
    expect(u.student?.fee_account?.total_amount.toString()).toBe("9250");
    expect(u.student?.fee_account?.due_date.toISOString()).toBe("2027-01-13T00:00:00.000Z");
  });

  it("lets the student sign in straight away with the Student ID", async () => {
    expect(await attemptLogin({ identifier: sid(1), password: PASSWORD, ip: "192.0.2.10" })).toMatchObject({ ok: true, role: "STUDENT" });
  });

  it("refuses a duplicate email without consuming an ID", async () => {
    const before = (await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence;
    expect(await enrol("dup", { email: email("one").toUpperCase().toLowerCase() })).toEqual({ ok: false, reason: "email_taken" });
    // the transaction rolled back, so the counter did not move and no orphan rows exist
    expect((await prisma.studentIdCounter.findUniqueOrThrow({ where: { academic_year: YEAR } })).last_sequence).toBe(before);
    expect(await prisma.student.count({ where: { full_name: "Student dup" } })).toBe(0);
  });

  it("refuses an unknown or inactive programme", async () => {
    expect(await enrol("bad", { programme_id: "nope" })).toEqual({ ok: false, reason: "invalid_programme" });
    const inactive = await prisma.programme.create({ data: { code: `X-${run}`, name: "Closed", tuition_fee: "1.00", is_active: false } });
    expect(await enrol("closed", { programme_id: inactive.id })).toEqual({ ok: false, reason: "invalid_programme" });
    await prisma.programme.delete({ where: { id: inactive.id } });
  });

  it("issues unique contiguous IDs for simultaneous enrolments, with one email winner", async () => {
    const results = await Promise.all([
      ...Array.from({ length: 8 }, (_, i) => enrol(`par${i}`)),
      enrol("same"),
      enrol("same"),
    ]);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "email_taken" }]);
    const seqs = results.flatMap((r) => (r.ok ? [Number(r.student_id.split("-")[2])] : [])).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 9 }, (_, i) => 2 + i));
  });
});

describe("updateStudentRecord / setEnrolmentStatus", () => {
  it("edits name, DOB and email, and leaves programme, year and ID alone", async () => {
    const r = await enrol("edit");
    if (!r.ok) throw new Error("setup");
    const res = await updateStudentRecord({
      id: r.student_ref_id,
      full_name: "Renamed Person",
      email: email("edit2"),
      date_of_birth: new Date("2002-02-02T00:00:00Z"),
      actor_id: staffId,
    });
    expect(res).toEqual({ ok: true });
    const s = await prisma.student.findUniqueOrThrow({ where: { id: r.student_ref_id }, include: { user: true } });
    expect(s).toMatchObject({ full_name: "Renamed Person", student_id: r.student_id, programme_id: programmeId, academic_year: YEAR, updated_by: staffId });
    expect(s.user.email).toBe(email("edit2"));
    expect(s.date_of_birth.toISOString().slice(0, 10)).toBe("2002-02-02");
  });

  it("rejects an email that belongs to someone else, changing nothing", async () => {
    const a = await enrol("ea");
    if (!a.ok) throw new Error("setup");
    const res = await updateStudentRecord({ id: a.student_ref_id, full_name: "Changed", email: email("one"), date_of_birth: new Date("2001-01-01"), actor_id: staffId });
    expect(res).toEqual({ ok: false, reason: "email_taken" });
    expect((await prisma.student.findUniqueOrThrow({ where: { id: a.student_ref_id } })).full_name).toBe("Student ea");
  });

  it("does not touch applicants that are not approved, or unknown ids", async () => {
    const pending = await prisma.user.create({
      data: {
        email: email("pend"), password_hash: "x", role: "STUDENT", account_status: "PENDING",
        student: { create: { full_name: "Pending P", date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: programmeId } },
      },
      include: { student: true },
    });
    const id = pending.student!.id;
    expect(await updateStudentRecord({ id, full_name: "Hacked", email: email("pend"), date_of_birth: new Date("2001-01-01"), actor_id: staffId })).toEqual({ ok: false, reason: "not_found" });
    expect(await setEnrolmentStatus({ id, enrolment_status: "WITHDRAWN", actor_id: staffId })).toEqual({ ok: false });
    expect(await getStudent(id)).toBeNull();
    expect(await setEnrolmentStatus({ id: "nope", enrolment_status: "WITHDRAWN", actor_id: staffId })).toEqual({ ok: false });
  });

  it("moves a student through every status", async () => {
    const r = await enrol("status");
    if (!r.ok) throw new Error("setup");
    for (const status of ["DEFERRED", "WITHDRAWN", "COMPLETED", "ENROLLED"] as const) {
      expect(await setEnrolmentStatus({ id: r.student_ref_id, enrolment_status: status, actor_id: staffId })).toEqual({ ok: true });
      expect((await prisma.student.findUniqueOrThrow({ where: { id: r.student_ref_id } })).enrolment_status).toBe(status);
    }
  });
});

describe("directory queries", () => {
  beforeAll(async () => {
    for (let i = 0; i < 14; i++) await enrol(`d${String(i).padStart(2, "0")}`, { programme_id: i % 7 === 0 ? otherProgrammeId : programmeId });
  });

  it("lists approved students only, 1-indexed with the standard meta", async () => {
    const all = await listStudents(q({ limit: "100" }));
    expect(all.data.every((s) => /^SMS-\d{4}-\d{4}$/.test(s.student_id))).toBe(true);
    expect(all.data.some((s) => s.email === email("pend"))).toBe(false); // pending applicant hidden
    expect(all.data.some((s) => s.email === email("staff"))).toBe(false);
    const p2 = await listStudents(q({ page: "2", limit: "10" }));
    expect(p2.meta).toMatchObject({ page: 2, limit: 10, total_count: all.meta.total_count });
    const seen = (await Promise.all([1, 2, 3, 4].map((page) => listStudents(q({ page: String(page), limit: "10" }))))).flatMap((p) => p.data.map((s) => s.id));
    expect(new Set(seen).size).toBe(all.meta.total_count);
  });

  it("filters by programme, year, status and search (name, email, Student ID)", async () => {
    expect((await listStudents(q({ programme_id: otherProgrammeId }))).meta.total_count).toBe(2);
    expect((await listStudents({ ...q(), academic_year: YEAR })).meta.total_count).toBeGreaterThan(10);
    expect((await listStudents({ ...q(), academic_year: YEAR + 1 })).meta.total_count).toBe(0);
    expect((await listStudents(q({ enrolment_status: "ENROLLED" }))).meta.total_count).toBeGreaterThan(0);
    expect((await listStudents(q({ search: "Student d03" }))).data).toHaveLength(1);
    expect((await listStudents(q({ search: email("d04").toUpperCase() }))).data).toHaveLength(1);
    expect((await listStudents(q({ search: sid(1).toLowerCase() }))).data[0]?.student_id).toBe(sid(1));
  });

  it("computes billed / paid / outstanding from ACTIVE payments only", async () => {
    const r = await enrol("money");
    if (!r.ok) throw new Error("setup");
    const fa = await prisma.feeAccount.findUniqueOrThrow({ where: { student_ref_id: r.student_ref_id } });
    await prisma.payment.createMany({
      data: [
        { fee_account_id: fa.id, amount: "4000.10", payment_date: new Date("2026-12-01"), reference_number: `R-${run}-1` },
        { fee_account_id: fa.id, amount: "1000.00", payment_date: new Date("2026-12-02"), reference_number: `R-${run}-2`, is_active: false, void_reason: "typo", voided_at: NOW },
      ],
    });
    const row = (await listStudents(q({ search: email("money") }), new Date("2027-03-01T00:00:00Z"))).data[0]!;
    expect(row.fees).toEqual({ billed: 925000, paid: 400010, outstanding: 524990, payment_status: "PARTIAL", is_overdue: true });
    const early = (await listStudents(q({ search: email("money") }), new Date("2027-01-13T00:00:00Z"))).data[0]!;
    expect(early.fees?.is_overdue).toBe(false); // due date itself is not overdue
  });

  it("counts fee holds with the same overdue rule (voided payments ignored)", async () => {
    const before = await getDirectorySummary(new Date("2027-03-01T00:00:00Z"));
    const r = await enrol("hold");
    if (!r.ok) throw new Error("setup");
    const after = await getDirectorySummary(new Date("2027-03-01T00:00:00Z"));
    expect(after.fee_holds).toBe(before.fee_holds + 1);
    expect(after.total).toBe(before.total + 1);
    // paying it in full clears the hold
    const fa = await prisma.feeAccount.findUniqueOrThrow({ where: { student_ref_id: r.student_ref_id } });
    await prisma.payment.create({ data: { fee_account_id: fa.id, amount: "9250.00", payment_date: new Date("2027-02-01"), reference_number: `R-${run}-3` } });
    expect((await getDirectorySummary(new Date("2027-03-01T00:00:00Z"))).fee_holds).toBe(before.fee_holds);
  });

  it("getStudent returns detail with creator name and null for unknown ids", async () => {
    const row = (await listStudents(q({ search: sid(1) }))).data[0]!;
    const d = await getStudent(row.id);
    expect(d).toMatchObject({ student_id: sid(1), created_by_name: email("staff") });
    expect(d?.programme.tuition_fee).toBe("9250");
    expect(await getStudent("nope")).toBeNull();
  });
});
