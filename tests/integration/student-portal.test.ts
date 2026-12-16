import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAssessment } from "@/features/assessments/service";
import { enrolStudent } from "@/features/enrolment/service";
import { recordPayment, voidPayment } from "@/features/fees/service";
import { saveGrade } from "@/features/marksheet/service";
import { getMyAssessment, getMyAssessments, getMyFees, getMyMarksheet, getOverview } from "@/features/student-portal/queries";
import { myAssessmentsQuerySchema, myFeesQuerySchema, myMarksheetQuerySchema } from "@/features/student-portal/schema";
import { prisma } from "@/shared/lib/prisma";

const run = Date.now().toString(36);
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const ENROL = new Date("2026-12-14T12:00:00Z"); // fee due 2027-01-13
const NOW = new Date("2027-03-01T10:00:00Z"); // past due
const email = (n: string) => `test-${run}-${n}@example.com`;
const fq = (o: Record<string, string> = {}) => myFeesQuerySchema.parse(o);
const mq = (o: Record<string, string> = {}) => myMarksheetQuerySchema.parse(o);
const aq = (o: Record<string, string> = {}) => myAssessmentsQuerySchema.parse(o);

let staffId = "";
let progP = "";
let progQ = "";
const ref: Record<string, string> = {};
const prog: Record<string, string> = {};
const asm: Record<string, string> = {};
const me = (n: string, enrolment_status = "ENROLLED") => ({ id: ref[n], programme_id: prog[n], enrolment_status });
const SECRET = `Hold-secret-${run}`;

beforeAll(async () => {
  progP = (await prisma.programme.create({ data: { code: `SP-${run}`, name: "Portal P", tuition_fee: "1000.00" } })).id;
  progQ = (await prisma.programme.create({ data: { code: `SQ-${run}`, name: "Portal Q", tuition_fee: "2000.00" } })).id;
  staffId = (await prisma.user.create({ data: { email: email("staff"), password_hash: bcrypt.hashSync("x", 4), role: "STAFF", account_status: "ACTIVE" } })).id;
  for (const [n, p] of [["ann", progP], ["bob", progP], ["zed", progQ], ["nobody", progP]] as const) {
    const r = await enrolStudent({ full_name: `Sp ${n}`, email: email(n), date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: p, password: "CorrectHorse9!", actor_id: staffId }, ENROL);
    if (!r.ok) throw new Error("setup");
    ref[n] = r.student_ref_id;
    prog[n] = p;
  }
  const mk = async (key: string, title: string, module: string, programme_id: string, deadline: string) => {
    const a = await createAssessment({ title, module, programme_id, deadline: new Date(deadline), actor_id: staffId });
    if (!a.ok) throw new Error("setup");
    asm[key] = a.id;
  };
  await mk("open", `Open ${run}`, "SP101 - Open Module", progP, "2027-03-10T00:00:00Z");
  await mk("open2", `Open Two ${run}`, "SP102 - Another", progP, "2027-03-20T00:00:00Z");
  await mk("past", `Past ${run}`, "SP103 - Past Module", progP, "2027-02-20T00:00:00Z");
  await mk("other", `Other ${run}`, "SQ201 - Other Programme", progQ, "2027-03-10T00:00:00Z");

  // fees: ann pays 400, then a 100 payment is voided; bob pays everything
  await recordPayment({ student_ref_id: ref.ann, amount_minor: 40000, payment_date: new Date("2027-01-02"), reference_number: `${run}-ann-1`, actor_id: staffId });
  await recordPayment({ student_ref_id: ref.ann, amount_minor: 10000, payment_date: new Date("2027-01-05"), reference_number: `${run}-ann-void`, actor_id: staffId });
  const v = await prisma.payment.findUniqueOrThrow({ where: { reference_number: `${run}-ann-void` } });
  await voidPayment({ payment_id: v.id, student_ref_id: ref.ann, reason: SECRET, actor_id: staffId });
  await recordPayment({ student_ref_id: ref.bob, amount_minor: 100000, payment_date: new Date("2027-01-03"), reference_number: `${run}-bob-1`, actor_id: staffId });

  // grades: ann has one published and one withheld (with a private reason); bob has a published 30
  const g = (n: string, a: string, score: number, pub: boolean, reason?: string) =>
    saveGrade({ assessment_id: asm[a], student_ref_id: ref[n], score, is_published: pub, withhold_reason: reason, confirm_fee_hold: true, actor_id: staffId, today: NOW });
  await g("ann", "open", 80, true);
  await g("ann", "past", 55, false, SECRET);
  await g("bob", "open", 30, true);

  // submissions: ann submitted the past one late; bob submitted open2
  await prisma.submission.create({ data: { student_ref_id: ref.ann, assessment_id: asm.past, file_name: "ann.pdf", stored_path: `${run}-a`, is_late: true } });
  await prisma.submission.create({ data: { student_ref_id: ref.bob, assessment_id: asm.open2, file_name: "bob.pdf", stored_path: `${run}-b`, is_late: false } });
});
afterAll(async () => {
  const ids = (await prisma.user.findMany({ where: { email: { startsWith: `test-${run}-` } }, select: { id: true } })).map((u) => u.id);
  const refs = (await prisma.student.findMany({ where: { user_id: { in: ids } }, select: { id: true } })).map((s) => s.id);
  await prisma.grade.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.submission.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.assessment.deleteMany({ where: { programme_id: { in: [progP, progQ] } } });
  await prisma.payment.deleteMany({ where: { fee_account: { student_ref_id: { in: refs } } } });
  await prisma.feeAccount.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.student.deleteMany({ where: { id: { in: refs } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.studentIdCounter.deleteMany({ where: { academic_year: YEAR } });
  await prisma.programme.deleteMany({ where: { id: { in: [progP, progQ] } } });
  await prisma.$disconnect();
});

describe("getMyFees", () => {
  it("summarises ONLY the student's own active payments; voided ones and their reasons stay hidden", async () => {
    const f = (await getMyFees(ref.ann, fq(), NOW))!;
    expect(f.fees).toMatchObject({ billed: 100000, paid: 40000, outstanding: 60000, payment_status: "PARTIAL", is_overdue: true });
    expect(f.active_payment_count).toBe(1);
    expect(f.payments.data.map((p) => p.reference_number)).toEqual([`${run}-ann-1`]);
    const json = JSON.stringify(f);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain(`${run}-ann-void`);
    expect(json).not.toContain(`${run}-bob-1`);
    expect(f.programme_code).toBe(`SP-${run}`);
  });
  it("a fully paid student is clear; search and pagination work", async () => {
    const f = (await getMyFees(ref.bob, fq(), NOW))!;
    expect(f.fees).toMatchObject({ outstanding: 0, payment_status: "PAID", is_overdue: false });
    expect((await getMyFees(ref.bob, fq({ search: "BOB-1" }), NOW))!.payments.meta.total_count).toBe(1);
    expect((await getMyFees(ref.bob, fq({ search: "nope" }), NOW))!.payments.meta.total_count).toBe(0);
    expect((await getMyFees(ref.bob, fq({ page: "2" }), NOW))!.payments.meta).toMatchObject({ page: 2, count: 0, total_count: 1 });
  });
  it("unknown student ids get nothing", async () => {
    expect(await getMyFees("nope", fq(), NOW)).toBeNull();
  });
});

describe("getMyMarksheet", () => {
  it("shows published results only; a withheld one is counted but never exposed", async () => {
    const m = await getMyMarksheet(ref.ann, mq());
    expect(m.rows.data).toHaveLength(1);
    expect(m.rows.data[0]).toMatchObject({ module_code: "SP101", module_name: "Open Module", score: 80, classification: "DISTINCTION" });
    expect(m).toMatchObject({ published_count: 1, withheld_count: 1, average: 80, standing: "DISTINCTION" });
    const json = JSON.stringify(m);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain(`Past ${run}`); // the withheld assessment's title
    expect(json).not.toContain('"score":55');
    expect(json).not.toContain('"score":30'); // bob's grade
  });
  it("is isolated per student and handles nothing published", async () => {
    expect((await getMyMarksheet(ref.bob, mq())).rows.data.map((r) => r.score)).toEqual([30]);
    const none = await getMyMarksheet(ref.nobody, mq());
    expect(none).toMatchObject({ published_count: 0, withheld_count: 0, average: null, standing: null });
    expect(none.rows.meta.total_count).toBe(0);
  });
  it("filters by classification and search; a result published later appears, and withdrawing hides it again", async () => {
    expect((await getMyMarksheet(ref.ann, mq({ classification: "FAIL" }))).rows.meta.total_count).toBe(0);
    expect((await getMyMarksheet(ref.ann, mq({ classification: "DISTINCTION" }))).rows.meta.total_count).toBe(1);
    expect((await getMyMarksheet(ref.ann, mq({ search: "open module" }))).rows.meta.total_count).toBe(1);
    expect((await getMyMarksheet(ref.ann, mq({ search: "zzz" }))).rows.meta.total_count).toBe(0);
    await saveGrade({ assessment_id: asm.past, student_ref_id: ref.ann, score: 55, is_published: true, confirm_fee_hold: true, actor_id: staffId, today: NOW });
    const after = await getMyMarksheet(ref.ann, mq());
    expect(after).toMatchObject({ published_count: 2, withheld_count: 0, average: 67.5, standing: "MERIT" });
    await saveGrade({ assessment_id: asm.past, student_ref_id: ref.ann, score: 55, is_published: false, withhold_reason: SECRET, actor_id: staffId, today: NOW });
    expect((await getMyMarksheet(ref.ann, mq())).published_count).toBe(1);
  });
  it("an inactive assessment's grade disappears", async () => {
    await prisma.assessment.update({ where: { id: asm.open }, data: { is_active: false } });
    expect((await getMyMarksheet(ref.ann, mq())).published_count).toBe(0);
    await prisma.assessment.update({ where: { id: asm.open }, data: { is_active: true } });
  });
});

describe("getMyAssessments", () => {
  it("lists only the student's own programme, with only their own submissions", async () => {
    const a = await getMyAssessments(me("ann"), aq(), NOW);
    expect(a.data.map((x) => x.id).sort()).toEqual([asm.open, asm.open2, asm.past].sort());
    expect(a.data.map((x) => x.id)).not.toContain(asm.other);
    const by = (id: string) => a.data.find((x) => x.id === id)!;
    expect(by(asm.past)).toMatchObject({ is_open: false, status: "LATE", module_code: "SP103" });
    expect(by(asm.past).submission?.file_name).toBe("ann.pdf");
    expect(by(asm.open)).toMatchObject({ is_open: true, status: "NOT_SUBMITTED", submission: null });
    expect(by(asm.open2).submission).toBeNull(); // bob's submission is not ann's
    expect(JSON.stringify(a)).not.toContain("bob.pdf");
    // soonest deadline first
    expect(a.data.map((x) => x.id)).toEqual([asm.past, asm.open, asm.open2]);
  });
  it("another programme sees only its own; status and search filter", async () => {
    expect((await getMyAssessments(me("zed"), aq(), NOW)).data.map((x) => x.id)).toEqual([asm.other]);
    expect((await getMyAssessments(me("ann"), aq({ status: "OPEN" }), NOW)).data.map((x) => x.id)).toEqual([asm.open, asm.open2]);
    expect((await getMyAssessments(me("ann"), aq({ status: "PAST_DEADLINE" }), NOW)).data.map((x) => x.id)).toEqual([asm.past]);
    expect((await getMyAssessments(me("ann"), aq({ search: "another" }), NOW)).data.map((x) => x.id)).toEqual([asm.open2]);
    expect((await getMyAssessments(me("bob"), aq(), NOW)).data.find((x) => x.id === asm.open2)?.status).toBe("ON_TIME");
  });
  it("can_submit follows the service rules: replace until the deadline, never when final, never when not enrolled", async () => {
    const a = await getMyAssessments(me("ann"), aq(), NOW);
    const by = (id: string) => a.data.find((x) => x.id === id)!;
    expect(by(asm.open).can_submit).toBe(true); // first submission, open
    expect(by(asm.past).can_submit).toBe(false); // already submitted, deadline passed: final
    const b = await getMyAssessments(me("bob"), aq(), NOW);
    expect(b.data.find((x) => x.id === asm.open2)!.can_submit).toBe(true); // open, may replace
    expect(b.data.find((x) => x.id === asm.past)!.can_submit).toBe(true); // closed but never submitted: a late first submission is allowed
    for (const status of ["DEFERRED", "WITHDRAWN"]) {
      const d = await getMyAssessments(me("ann", status), aq(), NOW);
      expect(d.data.every((x) => !x.can_submit), status).toBe(true);
    }
  });
  it("the Submitted filter returns only the student's own submitted work", async () => {
    expect((await getMyAssessments(me("ann"), aq({ status: "SUBMITTED" }), NOW)).data.map((x) => x.id)).toEqual([asm.past]);
    expect((await getMyAssessments(me("bob"), aq({ status: "SUBMITTED" }), NOW)).data.map((x) => x.id)).toEqual([asm.open2]);
    expect((await getMyAssessments(me("nobody"), aq({ status: "SUBMITTED" }), NOW)).data).toEqual([]);
  });
  it("getMyAssessment returns one of the student's own programme only", async () => {
    expect((await getMyAssessment(me("ann"), asm.open, NOW))?.id).toBe(asm.open);
    expect((await getMyAssessment(me("ann"), asm.past, NOW))?.submission?.file_name).toBe("ann.pdf");
    expect(await getMyAssessment(me("ann"), asm.other, NOW)).toBeNull(); // another programme
    expect(await getMyAssessment(me("zed"), asm.open, NOW)).toBeNull();
    expect(await getMyAssessment(me("ann"), "nope", NOW)).toBeNull();
    expect((await getMyAssessment(me("bob"), asm.open2, NOW))?.submission?.file_name).toBe("bob.pdf");
    expect((await getMyAssessment(me("ann"), asm.open2, NOW))?.submission).toBeNull(); // bob's file is not ann's
  });
  it("garbage params fall back to defaults", () => {
    expect(myAssessmentsQuerySchema.parse({ status: "BOGUS", notice: "x", drawer: "evil", page: "-1" })).toMatchObject({ status: undefined, notice: undefined, drawer: undefined, page: 1 });
  });
});

describe("getOverview", () => {
  it("combines fees, open work still to do, and recent published results", async () => {
    const o = await getOverview(me("ann"), NOW);
    expect(o.fees?.fees).toMatchObject({ outstanding: 60000, is_overdue: true });
    expect(o.action_required.map((x) => x.id)).toEqual([asm.open, asm.open2]);
    expect(o.action_total).toBe(2);
    expect(o.recent_results.map((r) => r.score)).toEqual([80]);
  });
  it("deferred and withdrawn students are not asked to submit (they cannot)", async () => {
    for (const status of ["DEFERRED", "WITHDRAWN"]) {
      const o = await getOverview(me("nobody", status), NOW);
      expect(o.action_required).toEqual([]);
      expect(o.action_total).toBe(0);
    }
    expect((await getOverview(me("nobody"), NOW)).action_total).toBe(2);
  });
  it("submitted work is no longer 'action required'", async () => {
    const o = await getOverview(me("bob"), NOW);
    expect(o.action_required.map((x) => x.id)).toEqual([asm.open]); // open2 was submitted
    expect(o.fees?.fees.payment_status).toBe("PAID");
  });
});
