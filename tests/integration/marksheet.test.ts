import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAssessment } from "@/features/assessments/service";
import { enrolStudent, setEnrolmentStatus } from "@/features/enrolment/service";
import { recordPayment, voidPayment } from "@/features/fees/service";
import { getAssessmentForMarksheet, getGradeRow, getMarksheet, listAssessmentOptions } from "@/features/marksheet/queries";
import { marksheetQuerySchema } from "@/features/marksheet/schema";
import { bulkPublishEligible, saveGrade } from "@/features/marksheet/service";
import { prisma } from "@/shared/lib/prisma";

const run = Date.now().toString(36);
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const ENROL = new Date("2026-12-14T12:00:00Z"); // fee due 2027-01-13
const AFTER = new Date("2027-03-01T00:00:00Z"); // past due
const BEFORE = new Date("2027-01-13T00:00:00Z"); // due date itself: no hold
const email = (n: string) => `test-${run}-${n}@example.com`;
const q = (over: Record<string, string> = {}) => marksheetQuerySchema.parse(over);

let progA = "";
let progB = "";
let staffId = "";
let aId = "";
let otherAssessment = "";
const ref: Record<string, string> = {};

const grade = (name: string, score: number, extra: Partial<Parameters<typeof saveGrade>[0]> = {}) =>
  saveGrade({ assessment_id: aId, student_ref_id: ref[name], score, is_published: false, actor_id: staffId, today: AFTER, ...extra });
const row = (name: string) => prisma.grade.findUniqueOrThrow({ where: { student_ref_id_assessment_id: { student_ref_id: ref[name], assessment_id: aId } } });
const pay = (name: string, minor: number, reference: string) =>
  recordPayment({ student_ref_id: ref[name], amount_minor: minor, payment_date: new Date("2027-01-01"), reference_number: `${run}-${reference}`, actor_id: staffId });

beforeAll(async () => {
  progA = (await prisma.programme.create({ data: { code: `MA-${run}`, name: "Mark A", tuition_fee: "1000.00" } })).id;
  progB = (await prisma.programme.create({ data: { code: `MB-${run}`, name: "Mark B", tuition_fee: "1000.00" } })).id;
  staffId = (await prisma.user.create({ data: { email: email("staff"), password_hash: bcrypt.hashSync("x", 4), role: "STAFF", account_status: "ACTIVE" } })).id;
  for (const n of ["ann", "bob", "cat", "dan", "eve", "gus", "hal"]) {
    const r = await enrolStudent({ full_name: `Mk ${n}`, email: email(n), date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: progA, password: "CorrectHorse9!", actor_id: staffId }, ENROL);
    if (!r.ok) throw new Error("setup");
    ref[n] = r.student_ref_id;
  }
  const o = await enrolStudent({ full_name: "Mk other", email: email("other"), date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: progB, password: "CorrectHorse9!", actor_id: staffId }, ENROL);
  if (!o.ok) throw new Error("setup");
  ref.other = o.student_ref_id;
  const a = await createAssessment({ title: `Marks ${run}`, module: "MK101 - Marks", programme_id: progA, deadline: new Date("2027-02-01T00:00:00Z"), actor_id: staffId });
  const b = await createAssessment({ title: `Marks B ${run}`, module: "MK102 - Marks", programme_id: progB, deadline: new Date("2027-02-02T00:00:00Z"), actor_id: staffId });
  if (!a.ok || !b.ok) throw new Error("setup");
  aId = a.id;
  otherAssessment = b.id;
  // ann, bob, cat, gus, hal fully paid (no hold); dan and eve have not paid anything (fee hold after the due date)
  for (const n of ["ann", "bob", "cat", "gus", "hal"]) await pay(n, 100000, n);
  // deferred + withdrawn students with nothing to grade are not on the marksheet
  await setEnrolmentStatus({ id: ref.gus, enrolment_status: "DEFERRED", actor_id: staffId });
  await setEnrolmentStatus({ id: ref.hal, enrolment_status: "WITHDRAWN", actor_id: staffId });
  // hal withdrew after submitting, so still appears
  await prisma.submission.create({ data: { student_ref_id: ref.hal, assessment_id: aId, file_name: "h.pdf", stored_path: `${run}-h`, is_late: true } });
  await prisma.submission.create({ data: { student_ref_id: ref.ann, assessment_id: aId, file_name: "a.pdf", stored_path: `${run}-a`, is_late: false } });
});
afterAll(async () => {
  const ids = (await prisma.user.findMany({ where: { email: { startsWith: `test-${run}-` } }, select: { id: true } })).map((u) => u.id);
  const refs = (await prisma.student.findMany({ where: { user_id: { in: ids } }, select: { id: true } })).map((s) => s.id);
  await prisma.grade.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.submission.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.assessment.deleteMany({ where: { programme_id: { in: [progA, progB] } } });
  await prisma.payment.deleteMany({ where: { fee_account: { student_ref_id: { in: refs } } } });
  await prisma.feeAccount.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.student.deleteMany({ where: { id: { in: refs } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.studentIdCounter.deleteMany({ where: { academic_year: YEAR } });
  await prisma.programme.deleteMany({ where: { id: { in: [progA, progB] } } });
  await prisma.$disconnect();
});

describe("saveGrade", () => {
  it("creates a grade, derives the classification and records the actor", async () => {
    expect(await grade("ann", 64)).toEqual({ ok: true, created: true });
    expect(await row("ann")).toMatchObject({ score: 64, classification: "MERIT", is_published: false, withhold_reason: null, created_by: staffId, updated_by: staffId });
  });

  it("upserts on [student, assessment]: re-saving edits the same row", async () => {
    expect(await grade("ann", 72, { is_published: false, withhold_reason: "  Awaiting moderation " })).toEqual({ ok: true, created: false });
    expect(await row("ann")).toMatchObject({ score: 72, classification: "DISTINCTION", withhold_reason: "Awaiting moderation" });
    expect(await prisma.grade.count({ where: { student_ref_id: ref.ann, assessment_id: aId } })).toBe(1);
  });

  it("classifies every boundary correctly through the service", async () => {
    for (const [score, cls] of [[0, "FAIL"], [39, "FAIL"], [40, "PASS"], [59, "PASS"], [60, "MERIT"], [69, "MERIT"], [70, "DISTINCTION"], [100, "DISTINCTION"]] as const) {
      await grade("bob", score);
      expect((await row("bob")).classification, String(score)).toBe(cls);
    }
  });

  it("edits score and visibility AFTER publication, clearing the reason when published", async () => {
    await grade("cat", 55, { is_published: true });
    expect(await row("cat")).toMatchObject({ is_published: true, withhold_reason: null, classification: "PASS" });
    await grade("cat", 80, { is_published: true }); // edit while published
    expect(await row("cat")).toMatchObject({ score: 80, classification: "DISTINCTION", is_published: true });
    await grade("cat", 80, { is_published: false, withhold_reason: "Moderation query" }); // withdraw it again
    expect(await row("cat")).toMatchObject({ is_published: false, withhold_reason: "Moderation query", updated_by: staffId });
  });

  it("requires confirmation to publish for a fee-hold student, but never to withhold", async () => {
    const blocked = await grade("dan", 65, { is_published: true });
    expect(blocked).toMatchObject({ ok: false, reason: "fee_hold_unconfirmed", outstanding: 100000 });
    expect(await prisma.grade.count({ where: { student_ref_id: ref.dan, assessment_id: aId } })).toBe(0); // nothing written
    expect(await grade("dan", 65, { is_published: false, withhold_reason: "Fee hold" })).toMatchObject({ ok: true });
    expect(await grade("dan", 65, { is_published: true, confirm_fee_hold: true })).toMatchObject({ ok: true });
    expect(await row("dan")).toMatchObject({ is_published: true });
    await grade("dan", 65, { is_published: false });
  });

  it("no fee hold before the due date, and none once the balance is paid; a voided payment brings it back", async () => {
    expect(await grade("eve", 50, { is_published: true, today: BEFORE })).toMatchObject({ ok: true }); // due date itself: no hold
    await grade("eve", 50, { is_published: false });
    await pay("eve", 100000, "eve");
    expect(await grade("eve", 50, { is_published: true })).toMatchObject({ ok: true }); // paid in full
    await grade("eve", 50, { is_published: false });
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference_number: `${run}-eve` } });
    await voidPayment({ payment_id: p.id, student_ref_id: ref.eve, reason: "Bounced", actor_id: staffId });
    expect(await grade("eve", 50, { is_published: true })).toMatchObject({ ok: false, reason: "fee_hold_unconfirmed" });
  });

  it("refuses students on another programme, unknown ids and inactive assessments, writing nothing", async () => {
    expect(await grade("other", 50)).toEqual({ ok: false, reason: "not_found" });
    expect(await saveGrade({ assessment_id: aId, student_ref_id: "nope", score: 50, is_published: false, actor_id: staffId })).toEqual({ ok: false, reason: "not_found" });
    expect(await saveGrade({ assessment_id: "nope", student_ref_id: ref.ann, score: 50, is_published: false, actor_id: staffId })).toEqual({ ok: false, reason: "not_found" });
    expect(await prisma.grade.count({ where: { student_ref_id: ref.other } })).toBe(0);
  });

  it("two simultaneous first saves leave exactly one row", async () => {
    const results = await Promise.all([grade("gus", 41), grade("gus", 42), grade("gus", 43)]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await prisma.grade.count({ where: { student_ref_id: ref.gus, assessment_id: aId } })).toBe(1);
  });
});

describe("bulkPublishEligible", () => {
  it("publishes only eligible results: graded, no fee hold, no deliberate withhold reason, student still on the marksheet", async () => {
    // state: ann 72 withheld WITH reason, bob 100 withheld, cat 80 withheld WITH reason, dan/eve withheld with a fee hold, gus 4x withheld
    const gus = await prisma.student.findUniqueOrThrow({ where: { id: ref.gus }, select: { user_id: true } });
    const a = (await getAssessmentForMarksheet(aId))!;

    // a deactivated student is neither counted nor published
    await prisma.user.update({ where: { id: gus.user_id }, data: { is_active: false } });
    expect((await getMarksheet(a, q(), AFTER)).summary.eligible).toBe(1); // bob only
    expect(await bulkPublishEligible({ assessment_id: aId, actor_id: staffId, today: AFTER })).toEqual({ ok: true, published: 1 });
    expect((await row("gus")).is_published).toBe(false);
    await prisma.user.update({ where: { id: gus.user_id }, data: { is_active: true } });

    // the button count matches what is published
    expect((await getMarksheet(a, q(), AFTER)).summary.eligible).toBe(1); // gus
    expect(await bulkPublishEligible({ assessment_id: aId, actor_id: staffId, today: AFTER })).toEqual({ ok: true, published: 1 });

    // deliberate withholds, and fee-hold students, were left alone
    for (const n of ["ann", "cat", "dan", "eve"]) expect((await row(n)).is_published, n).toBe(false);
    expect((await row("cat")).withhold_reason).toBe("Moderation query");
    expect((await row("bob")).is_published).toBe(true);

    expect(await bulkPublishEligible({ assessment_id: aId, actor_id: staffId, today: AFTER })).toEqual({ ok: true, published: 0 }); // idempotent
    expect(await bulkPublishEligible({ assessment_id: "nope", actor_id: staffId })).toEqual({ ok: false, published: 0 });

    // staff publish the deliberately withheld ones one by one (no fee hold)
    await grade("ann", 72, { is_published: true });
    await grade("cat", 80, { is_published: true });
  });
});

describe("marksheet queries", () => {
  it("lists gradable students for the assessment's programme: enrolled, plus anyone who submitted or was graded", async () => {
    const a = (await getAssessmentForMarksheet(aId))!;
    const { rows } = await getMarksheet(a, q({ limit: "100" }), AFTER);
    const names = rows.data.map((r) => r.full_name).sort();
    // gus is DEFERRED but was graded, hal is WITHDRAWN but submitted; both stay visible. The other programme's student never does.
    expect(names).toEqual(["Mk ann", "Mk bob", "Mk cat", "Mk dan", "Mk eve", "Mk gus", "Mk hal"]);
    const by = (n: string) => rows.data.find((r) => r.full_name === `Mk ${n}`)!;
    expect(by("ann").submission).toBe("ON_TIME");
    expect(by("hal").submission).toBe("LATE");
    expect(by("bob").submission).toBe("MISSING");
    expect(by("dan").fee_hold).toBe(100000);
    expect(by("ann").fee_hold).toBeNull();
    expect(by("hal").grade).toBeNull(); // not graded yet
    expect(by("ann").grade).toMatchObject({ score: 72, classification: "DISTINCTION", is_published: true });
  });

  it("summarises graded / published / withheld / eligible / fee holds", async () => {
    const a = (await getAssessmentForMarksheet(aId))!;
    const { summary } = await getMarksheet(a, q(), AFTER);
    expect(summary).toMatchObject({ graded: 6, published: 4, withheld: 2, eligible: 0 });
    expect(summary.fee_holds).toBeGreaterThanOrEqual(2);
  });

  it("filters by classification, publication, fee hold and search; paginates 1-indexed", async () => {
    const a = (await getAssessmentForMarksheet(aId))!;
    const names = async (over: Record<string, string>) => (await getMarksheet(a, q({ limit: "100", ...over }), AFTER)).rows.data.map((r) => r.full_name.replace("Mk ", "")).sort();
    expect(await names({ classification: "DISTINCTION" })).toEqual(["ann", "bob", "cat"]);
    expect(await names({ classification: "MERIT" })).toEqual(["dan"]);
    expect(await names({ is_published: "true" })).toEqual(["ann", "bob", "cat", "gus"]);
    expect(await names({ is_published: "false" })).toEqual(["dan", "eve"]);
    expect(await names({ fee_hold: "1" })).toEqual(["dan", "eve"]);
    expect(await names({ search: "MK CAT" })).toEqual(["cat"]);
    const p2 = (await getMarksheet(a, q({ limit: "3", page: "2" }), AFTER)).rows.meta;
    expect(p2).toMatchObject({ page: 2, limit: 3, count: 3, total_count: 7 });
  });

  it("getGradeRow works for one student and refuses other programmes", async () => {
    const a = (await getAssessmentForMarksheet(aId))!;
    expect((await getGradeRow(a, ref.dan, AFTER))?.fee_hold).toBe(100000);
    expect(await getGradeRow(a, ref.other, AFTER)).toBeNull();
    expect(await getGradeRow(a, "nope", AFTER)).toBeNull();
  });

  it("assessment options can be narrowed by programme; garbage params fall back", async () => {
    expect((await listAssessmentOptions(progA)).map((o) => o.id)).toContain(aId);
    expect((await listAssessmentOptions(progA)).map((o) => o.id)).not.toContain(otherAssessment);
    expect(marksheetQuerySchema.parse({ classification: "BOGUS", is_published: "x", drawer: "evil", page: "-3" })).toMatchObject({ classification: undefined, is_published: undefined, drawer: undefined, page: 1 });
  });
});
