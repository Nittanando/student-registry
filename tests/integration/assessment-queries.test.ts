import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAssessment, getSubmissionsView, listAssessments } from "@/features/assessments/queries";
import { assessmentsQuerySchema } from "@/features/assessments/schema";
import { createAssessment } from "@/features/assessments/service";
import { enrolStudent, setEnrolmentStatus } from "@/features/enrolment/service";
import { prisma } from "@/shared/lib/prisma";

const run = Date.now().toString(36);
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const NOW = new Date("2027-03-10T12:00:00Z");
const DEADLINE = new Date("2027-03-10T09:00:00Z"); // already passed at NOW
const email = (n: string) => `test-${run}-${n}@example.com`;
const q = (over: Record<string, string> = {}) => assessmentsQuerySchema.parse({ search: `AQ ${run}`, ...over });

let progA = "";
let progB = "";
let staffId = "";
let aId = "";
const ref: Record<string, string> = {};

beforeAll(async () => {
  progA = (await prisma.programme.create({ data: { code: `QA-${run}`, name: "Q A", tuition_fee: "1.00" } })).id;
  progB = (await prisma.programme.create({ data: { code: `QB-${run}`, name: "Q B", tuition_fee: "1.00" } })).id;
  staffId = (await prisma.user.create({ data: { email: email("staff"), password_hash: bcrypt.hashSync("x", 4), role: "STAFF", account_status: "ACTIVE" } })).id;
  for (const n of ["ann", "bob", "cat", "dan", "eve", "flo"]) {
    const r = await enrolStudent({ full_name: `Stu ${n}`, email: email(n), date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: progA, password: "CorrectHorse9!", actor_id: staffId });
    if (!r.ok) throw new Error("setup");
    ref[n] = r.student_ref_id;
  }
  // a student on another programme never shows up as missing
  await enrolStudent({ full_name: "Stu other", email: email("other"), date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: progB, password: "CorrectHorse9!", actor_id: staffId });
  await setEnrolmentStatus({ id: ref.flo, enrolment_status: "WITHDRAWN", actor_id: staffId }); // not expected to submit

  const mk = async (title: string, programme: string, deadline: Date) => {
    const r = await createAssessment({ title, module: `${title.slice(0, 5)} - Mod`, programme_id: programme, deadline, actor_id: staffId });
    if (!r.ok) throw new Error("setup");
    return r.id;
  };
  aId = await mk(`AQ ${run} Main`, progA, DEADLINE);
  await mk(`AQ ${run} Future`, progA, new Date("2027-06-01T00:00:00Z"));
  await mk(`AQ ${run} Other`, progB, new Date("2027-06-02T00:00:00Z"));
  const sub = (n: string, late: boolean, minsAfter: number, active = true) =>
    prisma.submission.create({
      data: { student_ref_id: ref[n], assessment_id: aId, file_name: `${n}.pdf`, stored_path: `${run}-${n}`, is_late: late, is_active: active, submitted_at: new Date(DEADLINE.getTime() + minsAfter * 60000) },
    });
  await sub("ann", false, -30);
  await sub("bob", true, 556); // 9h16m late
  await sub("cat", true, 162);
  await sub("dan", false, -5, false); // inactive: not counted, so dan is missing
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
  await prisma.$disconnect();
});

describe("listAssessments", () => {
  it("filters by programme and status, and counts submitted and late (active only)", async () => {
    const all = await listAssessments(q(), NOW);
    expect(all.meta.total_count).toBe(3);
    const main = all.data.find((a) => a.title.endsWith("Main"))!;
    expect(main).toMatchObject({ submitted: 3, late: 2, status: "PAST_DEADLINE", programme_code: `QA-${run}` });
    expect((await listAssessments(q({ programme_id: progB }), NOW)).data).toHaveLength(1);
    expect((await listAssessments(q({ status: "OPEN" }), NOW)).data.map((a) => a.status)).toEqual(["OPEN", "OPEN"]);
    expect((await listAssessments(q({ status: "PAST_DEADLINE" }), NOW)).data.map((a) => a.title)).toEqual([`AQ ${run} Main`]);
  });

  it("finds by title or module, case-insensitively, and paginates 1-indexed", async () => {
    expect((await listAssessments(q({ search: `aq ${run} fut` }), NOW)).data).toHaveLength(1);
    expect((await listAssessments(q({ search: "AQ" + " " + run + " ".repeat(0) }), NOW)).meta.total_count).toBe(3);
    const p2 = await listAssessments(q({ limit: "2", page: "2" }), NOW);
    expect(p2.meta).toMatchObject({ page: 2, limit: 2, count: 1, total_count: 3 });
  });

  it("accepts the spec's is_late filter as an alias for the late / on-time pills", () => {
    expect(assessmentsQuerySchema.parse({ is_late: "true" }).filter).toBe("late");
    expect(assessmentsQuerySchema.parse({ is_late: "false" }).filter).toBe("ontime");
    expect(assessmentsQuerySchema.parse({ is_late: "maybe" }).filter).toBe("all");
    expect(assessmentsQuerySchema.parse({ filter: "missing", is_late: "true" }).filter).toBe("missing"); // explicit pill wins
  });

  it("falls back to defaults on garbage params", () => {
    const parsed = assessmentsQuerySchema.parse({ status: "BOGUS", filter: "nope", spage: "-4", page: "x", drawer: "evil" });
    expect(parsed).toMatchObject({ status: undefined, filter: "all", spage: 1, page: 1, drawer: undefined });
  });
});

describe("getSubmissionsView", () => {
  const view = async (over: Record<string, string> = {}) => {
    const a = (await getAssessment(aId))!;
    return getSubmissionsView(a, assessmentsQuerySchema.parse(over), 8);
  };

  it("counts all, on time, late and missing (enrolled on the programme, no active submission)", async () => {
    const v = await view();
    expect(v.counts).toEqual({ submitted: 3, ontime: 1, late: 2, missing: 2 }); // dan (inactive sub) and eve; flo is withdrawn
  });

  it("lists late submissions with how late they were", async () => {
    const late = (await view({ filter: "late" })).rows.data;
    expect(late.map((r) => [r.full_name, r.submission?.late_by])).toEqual([["Stu bob", "9h 16m"], ["Stu cat", "2h 42m"]]);
  });

  it("lists missing students only for this programme, never withdrawn ones", async () => {
    const names = (await view({ filter: "missing" })).rows.data.map((r) => r.full_name).sort();
    expect(names).toEqual(["Stu dan", "Stu eve"]);
    expect((await view({ filter: "missing" })).rows.data.every((r) => r.submission === null)).toBe(true);
  });

  it("filters on time and searches by name or Student ID", async () => {
    expect((await view({ filter: "ontime" })).rows.data.map((r) => r.full_name)).toEqual(["Stu ann"]);
    expect((await view({ sq: "stu cat" })).rows.data).toHaveLength(1);
    const ann = (await view({ filter: "ontime" })).rows.data[0];
    expect((await view({ sq: ann.student_id.toLowerCase() })).rows.data).toHaveLength(1);
  });

  it("paginates the inspector with its own 1-indexed page", async () => {
    const a = (await getAssessment(aId))!;
    const p2 = await getSubmissionsView(a, assessmentsQuerySchema.parse({ spage: "2" }), 2);
    expect(p2.rows.meta).toMatchObject({ page: 2, limit: 2, count: 1, total_count: 3 });
  });

  it("getAssessment reports the programme lock and returns null for unknown ids", async () => {
    expect((await getAssessment(aId))?.programme_locked).toBe(true);
    const free = await prisma.assessment.findFirstOrThrow({ where: { title: `AQ ${run} Future` } });
    expect((await getAssessment(free.id))?.programme_locked).toBe(false);
    expect(await getAssessment("nope")).toBeNull();
  });
});
