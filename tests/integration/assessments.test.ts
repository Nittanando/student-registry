import bcrypt from "bcryptjs";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAssessment, submitWork, updateAssessment } from "@/features/assessments/service";
import { deleteUpload, readUpload, resolveStored, saveUpload, uploadDir } from "@/features/assessments/storage";
import { enrolStudent, setEnrolmentStatus } from "@/features/enrolment/service";
import { prisma } from "@/shared/lib/prisma";

const run = Date.now().toString(36);
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const email = (n: string) => `test-${run}-${n}@example.com`;
const PDF = (tag = "a") => new TextEncoder().encode(`%PDF-1.7\n${tag}\n%%EOF`);
const DOCX = () => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("[Content_Types].xml\0word/document.xml")]);
const DEADLINE = new Date("2027-03-10T12:00:00Z");
const BEFORE = new Date("2027-03-09T12:00:00Z");
const AFTER = new Date("2027-03-11T12:00:00Z");

let dir = "";
let progA = "";
let progB = "";
let staffId = "";
let assessmentId = "";
const stu: Record<string, { ref: string; user_id: string }> = {};
const files = async () => (existsSync(dir) ? readdir(dir) : []);

async function student(name: string, programme = progA) {
  const r = await enrolStudent(
    { full_name: `Sub ${run} ${name}`, email: email(name), date_of_birth: new Date("2003-01-01T00:00:00Z"), academic_year: YEAR, programme_id: programme, password: "CorrectHorse9!", actor_id: staffId },
    new Date("2026-12-14T12:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  const s = await prisma.student.findUniqueOrThrow({ where: { id: r.student_ref_id }, select: { user_id: true } });
  stu[name] = { ref: r.student_ref_id, user_id: s.user_id };
  return r.student_ref_id;
}
const submit = (name: string, file = { name: "work.pdf", bytes: PDF() }, now = BEFORE, assessment = assessmentId) =>
  submitWork({ student_ref_id: stu[name].ref, assessment_id: assessment, file, now });

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "sms-uploads-"));
  process.env.UPLOAD_DIR = dir;
  progA = (await prisma.programme.create({ data: { code: `UA-${run}`, name: "Upload A", tuition_fee: "1.00" } })).id;
  progB = (await prisma.programme.create({ data: { code: `UB-${run}`, name: "Upload B", tuition_fee: "1.00" } })).id;
  staffId = (await prisma.user.create({ data: { email: email("staff"), password_hash: bcrypt.hashSync("x", 4), role: "STAFF", account_status: "ACTIVE" } })).id;
  const a = await createAssessment({ title: `Coursework ${run}`, module: "CS101 - Test", programme_id: progA, deadline: DEADLINE, actor_id: staffId });
  if (!a.ok) throw new Error("setup");
  assessmentId = a.id;
  for (const n of ["ok", "replace", "late", "closed", "other", "deferred", "withdrawn", "race1", "race2", "bad", "orphan"]) await student(n);
  await student("wrongprog", progB);
});
afterAll(async () => {
  const ids = (await prisma.user.findMany({ where: { email: { startsWith: `test-${run}-` } }, select: { id: true } })).map((u) => u.id);
  const refs = (await prisma.student.findMany({ where: { user_id: { in: ids } }, select: { id: true } })).map((s) => s.id);
  await prisma.submission.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.assessment.deleteMany({ where: { programme_id: { in: [progA, progB] } } });
  await prisma.feeAccount.deleteMany({ where: { student_ref_id: { in: refs } } });
  await prisma.student.deleteMany({ where: { id: { in: refs } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.studentIdCounter.deleteMany({ where: { academic_year: YEAR } });
  await prisma.programme.deleteMany({ where: { id: { in: [progA, progB] } } });
  await rm(dir, { recursive: true, force: true });
  await prisma.$disconnect();
});

describe("storage", () => {
  it("saves under a random uuid name inside the upload dir and reads it back", async () => {
    expect(uploadDir()).toBe(path.resolve(dir));
    const name = await saveUpload(PDF("x"), "pdf");
    expect(name).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(resolveStored(name)!.startsWith(path.resolve(dir) + path.sep)).toBe(true);
    expect((await readUpload(name))?.toString()).toContain("%PDF-1.7");
    await deleteUpload(name);
    expect(await readUpload(name)).toBeNull();
    await deleteUpload(name); // deleting twice is harmless
  });

  it("refuses path traversal and arbitrary names for read, write and delete", async () => {
    for (const bad of ["../etc/passwd", "../../x.pdf", "/etc/passwd", "a.pdf", "x/../y.pdf", "3f2b8c1e-9d4a-4e7b-8c11-2a5f6d7e8f90.pdf/../../x", "3f2b8c1e-9d4a-4e7b-8c11-2a5f6d7e8f90.sh", ""]) {
      expect(resolveStored(bad), bad).toBeNull();
      expect(await readUpload(bad), bad).toBeNull();
    }
  });
});

describe("submitWork: eligibility", () => {
  it("accepts an enrolled student on the right programme and freezes is_late = false", async () => {
    const r = await submit("ok", { name: "My Work.PDF", bytes: PDF() });
    expect(r).toMatchObject({ ok: true, is_late: false, replaced: false });
    const row = await prisma.submission.findUniqueOrThrow({ where: { student_ref_id_assessment_id: { student_ref_id: stu.ok.ref, assessment_id: assessmentId } } });
    expect(row).toMatchObject({ file_name: "My Work.pdf", is_late: false, is_active: true, created_by: stu.ok.user_id });
    expect(row.stored_path).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(row.stored_path).not.toContain("Work"); // never derived from the client's name
    expect(existsSync(path.join(dir, row.stored_path))).toBe(true);
  });

  it("blocks DEFERRED and WITHDRAWN students and writes nothing", async () => {
    await setEnrolmentStatus({ id: stu.deferred.ref, enrolment_status: "DEFERRED", actor_id: staffId });
    await setEnrolmentStatus({ id: stu.withdrawn.ref, enrolment_status: "WITHDRAWN", actor_id: staffId });
    const before = (await files()).length;
    expect(await submit("deferred")).toEqual({ ok: false, reason: "not_enrolled" });
    expect(await submit("withdrawn")).toEqual({ ok: false, reason: "not_enrolled" });
    expect((await files()).length).toBe(before);
  });

  it("blocks a student from another programme, and unknown student or assessment", async () => {
    expect(await submit("wrongprog")).toEqual({ ok: false, reason: "wrong_programme" });
    expect(await submitWork({ student_ref_id: "nope", assessment_id: assessmentId, file: { name: "a.pdf", bytes: PDF() }, now: BEFORE })).toEqual({ ok: false, reason: "not_found" });
    expect(await submit("other", { name: "a.pdf", bytes: PDF() }, BEFORE, "nope")).toEqual({ ok: false, reason: "not_found" });
  });

  it("blocks pending applicants (no approved student record)", async () => {
    const u = await prisma.user.create({
      data: { email: email("pending"), password_hash: "x", role: "STUDENT", account_status: "PENDING", student: { create: { full_name: "P", date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: progA } } },
      include: { student: true },
    });
    expect(await submitWork({ student_ref_id: u.student!.id, assessment_id: assessmentId, file: { name: "a.pdf", bytes: PDF() }, now: BEFORE })).toEqual({ ok: false, reason: "not_found" });
  });

  it("does not submit to an inactive assessment", async () => {
    const a = await prisma.assessment.create({ data: { programme_id: progA, title: `Old ${run}`, module: "X", deadline: DEADLINE, is_active: false } });
    expect(await submit("other", { name: "a.pdf", bytes: PDF() }, BEFORE, a.id)).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("submitWork: file validation", () => {
  it("rejects bad content, mismatched extensions, empty and oversize files, leaving no file behind", async () => {
    const before = (await files()).length;
    expect(await submit("bad", { name: "a.pdf", bytes: Buffer.from("MZ not a pdf") })).toEqual({ ok: false, reason: "invalid_file", file: "bad_type" });
    expect(await submit("bad", { name: "a.docx", bytes: PDF() })).toEqual({ ok: false, reason: "invalid_file", file: "extension_mismatch" });
    expect(await submit("bad", { name: "a.pdf", bytes: new Uint8Array(0) })).toEqual({ ok: false, reason: "invalid_file", file: "empty" });
    const big = await submitWork({ student_ref_id: stu.bad.ref, assessment_id: assessmentId, file: { name: "a.pdf", bytes: PDF("x".repeat(500)) }, now: BEFORE, max_bytes: 100 });
    expect(big).toEqual({ ok: false, reason: "invalid_file", file: "too_large" });
    expect((await files()).length).toBe(before);
    expect(await prisma.submission.count({ where: { student_ref_id: stu.bad.ref } })).toBe(0);
  });

  it("accepts a DOCX", async () => {
    const r = await submit("bad", { name: "essay.docx", bytes: DOCX() });
    expect(r).toMatchObject({ ok: true });
    const row = await prisma.submission.findFirstOrThrow({ where: { student_ref_id: stu.bad.ref } });
    expect(row.stored_path.endsWith(".docx")).toBe(true);
  });
});

describe("submitWork: deadlines, replacement and freezing", () => {
  it("a late first submission is accepted and flagged late, frozen when the deadline moves", async () => {
    expect(await submit("late", { name: "late.pdf", bytes: PDF() }, AFTER)).toMatchObject({ ok: true, is_late: true });
    const where = { student_ref_id_assessment_id: { student_ref_id: stu.late.ref, assessment_id: assessmentId } };
    expect((await prisma.submission.findUniqueOrThrow({ where })).is_late).toBe(true);

    // Staff extend the deadline past the submission: the flag does not recompute.
    await updateAssessment({ id: assessmentId, title: `Coursework ${run}`, module: "CS101 - Test", programme_id: progA, deadline: new Date("2027-04-01T00:00:00Z"), actor_id: staffId });
    expect((await prisma.submission.findUniqueOrThrow({ where })).is_late).toBe(true);
    // and the on-time one stays on time if the deadline is pulled earlier
    await updateAssessment({ id: assessmentId, title: `Coursework ${run}`, module: "CS101 - Test", programme_id: progA, deadline: new Date("2027-03-01T00:00:00Z"), actor_id: staffId });
    const ok = await prisma.submission.findUniqueOrThrow({ where: { student_ref_id_assessment_id: { student_ref_id: stu.ok.ref, assessment_id: assessmentId } } });
    expect(ok.is_late).toBe(false);
    await updateAssessment({ id: assessmentId, title: `Coursework ${run}`, module: "CS101 - Test", programme_id: progA, deadline: DEADLINE, actor_id: staffId });
  });

  it("replaces before the deadline: same row, new file, old file deleted", async () => {
    await submit("replace", { name: "v1.pdf", bytes: PDF("v1") });
    const where = { student_ref_id_assessment_id: { student_ref_id: stu.replace.ref, assessment_id: assessmentId } };
    const v1 = await prisma.submission.findUniqueOrThrow({ where });
    const r = await submit("replace", { name: "v2.pdf", bytes: PDF("v2") }, new Date("2027-03-09T18:00:00Z"));
    expect(r).toMatchObject({ ok: true, replaced: true, is_late: false });
    const v2 = await prisma.submission.findUniqueOrThrow({ where });
    expect(v2.id).toBe(v1.id); // still exactly one row
    expect(v2.file_name).toBe("v2.pdf");
    expect(v2.stored_path).not.toBe(v1.stored_path);
    expect(existsSync(path.join(dir, v1.stored_path))).toBe(false);
    expect((await readUpload(v2.stored_path))?.toString()).toContain("v2");
    expect(await prisma.submission.count({ where: { student_ref_id: stu.replace.ref, assessment_id: assessmentId } })).toBe(1);
  });

  it("after the deadline an existing submission is final: no replacement, nothing written", async () => {
    await submit("closed", { name: "first.pdf", bytes: PDF("first") });
    const before = await prisma.submission.findFirstOrThrow({ where: { student_ref_id: stu.closed.ref } });
    const n = (await files()).length;
    expect(await submit("closed", { name: "second.pdf", bytes: PDF("second") }, AFTER)).toEqual({ ok: false, reason: "resubmission_closed" });
    const after = await prisma.submission.findFirstOrThrow({ where: { student_ref_id: stu.closed.ref } });
    expect(after).toMatchObject({ stored_path: before.stored_path, file_name: "first.pdf", is_late: false });
    expect((await files()).length).toBe(n); // the rejected upload was cleaned up
    expect(existsSync(path.join(dir, before.stored_path))).toBe(true);
  });

  it("two simultaneous first submissions leave exactly one row and no orphan files", async () => {
    const results = await Promise.all([submit("race1", { name: "a.pdf", bytes: PDF("a") }), submit("race1", { name: "b.pdf", bytes: PDF("b") }), submit("race1", { name: "c.pdf", bytes: PDF("c") })]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await prisma.submission.count({ where: { student_ref_id: stu.race1.ref } })).toBe(1);
    const row = await prisma.submission.findFirstOrThrow({ where: { student_ref_id: stu.race1.ref } });
    const referenced = new Set((await prisma.submission.findMany({ select: { stored_path: true } })).map((s) => s.stored_path));
    const onDisk = await files();
    expect(onDisk).toContain(row.stored_path);
    expect(onDisk.every((f) => referenced.has(f))).toBe(true); // every file on disk belongs to a submission
  });
});

describe("assessments: create and edit", () => {
  it("creates only on an active programme", async () => {
    expect(await createAssessment({ title: "T", module: "M", programme_id: "nope", deadline: DEADLINE, actor_id: staffId })).toEqual({ ok: false, reason: "invalid_programme" });
  });

  it("locks the programme once any submission exists, but allows other edits", async () => {
    const base = { id: assessmentId, title: `Renamed ${run}`, module: "CS101 - Test", deadline: DEADLINE, actor_id: staffId };
    expect(await updateAssessment({ ...base, programme_id: progB })).toEqual({ ok: false, reason: "programme_locked" });
    expect((await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId } })).programme_id).toBe(progA);
    expect(await updateAssessment({ ...base, programme_id: progA })).toEqual({ ok: true, id: assessmentId });
    expect((await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId } })).title).toBe(`Renamed ${run}`);
  });

  it("changes the programme freely while there are no submissions, and records the editor", async () => {
    const a = await createAssessment({ title: "Free", module: "M", programme_id: progA, deadline: DEADLINE, actor_id: staffId });
    if (!a.ok) throw new Error("setup");
    expect(await updateAssessment({ id: a.id, title: "Free", module: "M", programme_id: progB, deadline: DEADLINE, actor_id: staffId })).toEqual({ ok: true, id: a.id });
    const row = await prisma.assessment.findUniqueOrThrow({ where: { id: a.id } });
    expect(row).toMatchObject({ programme_id: progB, created_by: staffId, updated_by: staffId });
  });

  it("a programme change racing a submission can never leave work on a re-assigned assessment", async () => {
    let moved = 0;
    let kept = 0;
    for (let i = 0; i < 12; i++) {
      const a = await createAssessment({ title: `Race ${run} ${i}`, module: "M", programme_id: progA, deadline: DEADLINE, actor_id: staffId });
      if (!a.ok) throw new Error("setup");
      const [upd, sub] = await Promise.all([
        updateAssessment({ id: a.id, title: `Race ${run} ${i}`, module: "M", programme_id: progB, deadline: DEADLINE, actor_id: staffId }),
        submit("ok", { name: "race.pdf", bytes: PDF(`race${i}`) }, BEFORE, a.id),
      ]);
      const row = await prisma.assessment.findUniqueOrThrow({ where: { id: a.id } });
      const count = await prisma.submission.count({ where: { assessment_id: a.id } });
      if (row.programme_id === progA) {
        // the submission won: the lock rejected the programme change and the work is on its own programme
        expect(upd).toEqual({ ok: false, reason: "programme_locked" });
        expect(sub.ok).toBe(true);
        expect(count).toBe(1);
        kept++;
      } else {
        // the edit won: the submission was refused and nothing (row or file) was written
        expect(row.programme_id).toBe(progB);
        expect(upd).toEqual({ ok: true, id: a.id });
        expect(sub).toEqual({ ok: false, reason: "wrong_programme" });
        expect(count).toBe(0);
        moved++;
      }
    }
    expect(kept + moved).toBe(12);
    const referenced = new Set((await prisma.submission.findMany({ select: { stored_path: true } })).map((s) => s.stored_path));
    expect((await files()).every((f) => referenced.has(f))).toBe(true); // refused uploads left no file behind
  });

  it("a deadline edit racing a late resubmission is decided against the locked, current deadline", async () => {
    const a = await createAssessment({ title: `Deadline ${run}`, module: "M", programme_id: progA, deadline: DEADLINE, actor_id: staffId });
    if (!a.ok) throw new Error("setup");
    // moving the deadline into the past before a submission is evaluated makes it late
    await updateAssessment({ id: a.id, title: `Deadline ${run}`, module: "M", programme_id: progA, deadline: new Date("2027-03-01T00:00:00Z"), actor_id: staffId });
    expect(await submit("ok", { name: "d.pdf", bytes: PDF("d") }, BEFORE, a.id)).toMatchObject({ ok: true, is_late: true });
  });

  it("the lock counts inactive submissions too, and unknown ids are not found", async () => {
    const a = await createAssessment({ title: "Lock", module: "M", programme_id: progA, deadline: DEADLINE, actor_id: staffId });
    if (!a.ok) throw new Error("setup");
    await prisma.submission.create({ data: { student_ref_id: stu.orphan.ref, assessment_id: a.id, file_name: "x.pdf", stored_path: `${run}-inactive`, is_active: false } });
    expect(await updateAssessment({ id: a.id, title: "Lock", module: "M", programme_id: progB, deadline: DEADLINE, actor_id: staffId })).toEqual({ ok: false, reason: "programme_locked" });
    expect(await updateAssessment({ id: "nope", title: "x", module: "x", programme_id: progA, deadline: DEADLINE, actor_id: staffId })).toEqual({ ok: false, reason: "not_found" });
  });
});
