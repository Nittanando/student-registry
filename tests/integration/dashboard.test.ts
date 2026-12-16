import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAssessmentOverview, getDashboard } from "@/features/dashboard/queries";
import { enrolStudent, setEnrolmentStatus } from "@/features/enrolment/service";
import { listOverdueAccounts } from "@/features/fees/queries";
import { recordPayment } from "@/features/fees/service";
import { prisma } from "@/shared/lib/prisma";

const run = Date.now().toString(36);
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const NOW = new Date("2027-03-01T10:00:00Z");
const email = (n: string) => `test-${run}-${n}@example.com`;

let programmeId = "";
let staffId = "";
const sids: Record<string, string> = {};

async function student(name: string) {
  const r = await enrolStudent(
    { full_name: `Dash ${run} ${name}`, email: email(name), date_of_birth: new Date("2003-01-01T00:00:00Z"), academic_year: YEAR, programme_id: programmeId, password: "CorrectHorse9!", actor_id: staffId },
    new Date("2026-12-14T12:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  sids[name] = r.student_ref_id;
  return r.student_ref_id;
}
const setDue = (name: string, due: string) =>
  prisma.feeAccount.update({ where: { student_ref_id: sids[name] }, data: { due_date: new Date(due) } });

beforeAll(async () => {
  programmeId = (await prisma.programme.create({ data: { code: `D-${run}`, name: "Dash Test", tuition_fee: "1000.00" } })).id;
  staffId = (await prisma.user.create({ data: { email: email("staff"), password_hash: bcrypt.hashSync("x", 4), role: "STAFF", account_status: "ACTIVE" } })).id;
});
afterAll(async () => {
  const ids = (await prisma.user.findMany({ where: { email: { startsWith: `test-${run}-` } }, select: { id: true } })).map((u) => u.id);
  const refs = (await prisma.student.findMany({ where: { user_id: { in: ids } }, select: { id: true } })).map((s) => s.id);
  await prisma.submission.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.assessment.deleteMany({ where: { programme_id: programmeId } });
  await prisma.payment.deleteMany({ where: { fee_account: { student_ref_id: { in: refs } } } });
  await prisma.feeAccount.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.student.deleteMany({ where: { id: { in: refs } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.studentIdCounter.deleteMany({ where: { academic_year: YEAR } });
  await prisma.programme.delete({ where: { id: programmeId } });
  await prisma.$disconnect();
});

describe("overdue triage", () => {
  it("lists overdue accounts oldest due date first, then largest balance, excluding settled and not-yet-due", async () => {
    await student("old");
    await student("older-small");
    await student("older-big");
    await student("settled");
    await student("notdue");
    await setDue("old", "2027-02-10");
    await setDue("older-small", "2027-01-05");
    await setDue("older-big", "2027-01-05");
    await setDue("settled", "2027-01-05");
    await setDue("notdue", "2027-03-01"); // due today: not overdue
    await recordPayment({ student_ref_id: sids["older-small"], amount_minor: 90000, payment_date: new Date("2027-01-01"), reference_number: `D-${run}-1`, actor_id: staffId }); // 100 left
    await recordPayment({ student_ref_id: sids.settled, amount_minor: 100000, payment_date: new Date("2027-01-01"), reference_number: `D-${run}-2`, actor_id: staffId });

    const mine = (await listOverdueAccounts(500, NOW)).filter((r) => r.full_name.startsWith(`Dash ${run} `));
    expect(mine.map((r) => r.full_name.replace(`Dash ${run} `, ""))).toEqual(["older-big", "older-small", "old"]);
    expect(mine.map((r) => r.outstanding)).toEqual([100000, 10000, 100000]);
  });

  it("respects the limit", async () => {
    expect(await listOverdueAccounts(2, NOW)).toHaveLength(2);
  });

  it("a voided payment puts the student back on the list", async () => {
    const before = (await listOverdueAccounts(500, NOW)).some((r) => r.student_ref_id === sids.settled);
    expect(before).toBe(false);
    await prisma.payment.updateMany({ where: { reference_number: `D-${run}-2` }, data: { is_active: false, void_reason: "x", voided_at: NOW } });
    expect((await listOverdueAccounts(500, NOW)).some((r) => r.student_ref_id === sids.settled)).toBe(true);
  });
});

describe("assessment overview", () => {
  it("counts submissions, late ones, and expected = ENROLLED approved students on the programme", async () => {
    const a = await prisma.assessment.create({ data: { programme_id: programmeId, title: `Coursework ${run}`, module: "CS101", deadline: new Date("2027-03-05T00:00:00Z") } });
    await prisma.assessment.create({ data: { programme_id: programmeId, title: `Closed ${run}`, module: "CS102", deadline: new Date("2027-02-20T00:00:00Z") } });
    await prisma.assessment.create({ data: { programme_id: programmeId, title: `Inactive ${run}`, module: "CS103", deadline: new Date("2027-03-06T00:00:00Z"), is_active: false } });

    const sub = (name: string, late: boolean, active = true) =>
      prisma.submission.create({ data: { student_ref_id: sids[name], assessment_id: a.id, file_name: "a.pdf", stored_path: `${run}-${name}`, is_late: late, is_active: active } });
    await sub("old", false);
    await sub("older-big", true);
    await sub("older-small", false, false); // inactive submission does not count
    await setEnrolmentStatus({ id: sids.notdue, enrolment_status: "DEFERRED", actor_id: staffId }); // deferred: not expected

    const o = await getAssessmentOverview(NOW, 500);
    const mine = o.rows.filter((r) => r.programme_code === `D-${run}`);
    const row = mine.find((r) => r.title === `Coursework ${run}`)!;
    expect(row).toMatchObject({ module: "CS101", submitted: 2, late: 1, expected: 4 }); // 5 students minus 1 deferred
    expect(mine.map((r) => r.title)).not.toContain(`Inactive ${run}`);
  });

  it("orders upcoming soonest first, then the most recently closed", async () => {
    const o = await getAssessmentOverview(NOW, 500);
    const titles = o.rows.filter((r) => r.programme_code === `D-${run}`).map((r) => r.title);
    expect(titles).toEqual([`Coursework ${run}`, `Closed ${run}`]);
  });

  it("active count includes only open, active assessments", async () => {
    const o = await getAssessmentOverview(NOW, 1);
    expect(o.active_count).toBeGreaterThanOrEqual(1);
    const before = o.active_count;
    await prisma.assessment.create({ data: { programme_id: programmeId, title: `Another ${run}`, module: "CS104", deadline: new Date("2027-04-01T00:00:00Z") } });
    expect((await getAssessmentOverview(NOW, 1)).active_count).toBe(before + 1);
  });
});

describe("getDashboard", () => {
  it("assembles every widget", async () => {
    const d = await getDashboard(NOW);
    expect(d.enrolled).toBeGreaterThan(0);
    expect(d.total).toBeGreaterThanOrEqual(d.enrolled);
    expect(d.ledger.overdue_accounts).toBeGreaterThanOrEqual(1);
    expect(d.overdue.length).toBeLessThanOrEqual(5);
    expect(d.queue.length).toBeLessThanOrEqual(5);
    expect(d.assessments.rows.length).toBeLessThanOrEqual(4);
    expect(d.pending).toBeGreaterThanOrEqual(d.queue.length);
  });
});
