import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { enrolStudent } from "@/features/enrolment/service";
import { getLedgerSummary, getPaymentDrawer, listFeeAccounts } from "@/features/fees/queries";
import { feesQuerySchema } from "@/features/fees/schema";
import { recordPayment, voidPayment } from "@/features/fees/service";
import { prisma } from "@/shared/lib/prisma";

const run = Date.now().toString(36);
const YEAR = 5000 + Math.floor(Math.random() * 4000);
const ENROL = new Date("2026-12-14T12:00:00Z"); // due 2027-01-13
const AFTER = new Date("2027-03-01T00:00:00Z"); // past due
const BEFORE = new Date("2027-01-13T00:00:00Z"); // due date itself: not overdue
const email = (n: string) => `test-${run}-${n}@example.com`;
const q = (over: Record<string, string> = {}) => feesQuerySchema.parse({ search: `Fee ${run}`, ...over });

let programmeId = "";
let otherProgrammeId = "";
let staffId = "";
let n = 0;

async function student(name: string, programme = programmeId) {
  const r = await enrolStudent(
    {
      full_name: `Fee ${run} ${name}`,
      email: email(name),
      date_of_birth: new Date("2003-01-01T00:00:00Z"),
      academic_year: YEAR,
      programme_id: programme,
      password: "CorrectHorse9!",
      actor_id: staffId,
    },
    ENROL,
  );
  if (!r.ok) throw new Error("setup failed");
  return r;
}
const ref = () => `T-${run}-${++n}`;
const pay = (id: string, pounds: string, reference = ref()) =>
  recordPayment({
    student_ref_id: id,
    amount_minor: Math.round(Number(pounds) * 100),
    payment_date: new Date("2026-12-14T00:00:00Z"),
    reference_number: reference,
    actor_id: staffId,
  });

beforeAll(async () => {
  programmeId = (await prisma.programme.create({ data: { code: `F-${run}`, name: "Fees Test", tuition_fee: "1000.00" } })).id;
  otherProgrammeId = (await prisma.programme.create({ data: { code: `G-${run}`, name: "Fees Other", tuition_fee: "250.50" } })).id;
  staffId = (
    await prisma.user.create({
      data: { email: email("staff"), password_hash: bcrypt.hashSync("x", 4), role: "STAFF", account_status: "ACTIVE" },
    })
  ).id;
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
  await prisma.$disconnect();
});

describe("recordPayment", () => {
  it("records a payment and reports the new remaining balance", async () => {
    const s = await student("basic");
    const r = await pay(s.student_ref_id, "400.25");
    expect(r).toMatchObject({ ok: true, remaining: 59975 });
    const row = await prisma.payment.findFirstOrThrow({ where: { fee_account: { student_ref_id: s.student_ref_id } } });
    expect(row).toMatchObject({ is_active: true, created_by: staffId, updated_by: staffId, void_reason: null, voided_at: null });
    expect(row.amount.toString()).toBe("400.25");
  });

  it("allows paying exactly the remaining balance, then nothing more", async () => {
    const s = await student("exact");
    expect(await pay(s.student_ref_id, "1000.00")).toMatchObject({ ok: true, remaining: 0 });
    expect(await pay(s.student_ref_id, "0.01")).toEqual({ ok: false, reason: "overpayment", remaining: 0 });
  });

  it("rejects an overpayment by a single penny and records nothing", async () => {
    const s = await student("over");
    await pay(s.student_ref_id, "999.50");
    expect(await pay(s.student_ref_id, "0.51")).toEqual({ ok: false, reason: "overpayment", remaining: 50 });
    expect(await prisma.payment.count({ where: { fee_account: { student_ref_id: s.student_ref_id } } })).toBe(1);
  });

  it("rejects a duplicate reference, across students too", async () => {
    const a = await student("dup-a");
    const b = await student("dup-b");
    const reference = ref();
    expect(await pay(a.student_ref_id, "10", reference)).toMatchObject({ ok: true });
    expect(await pay(a.student_ref_id, "10", reference)).toEqual({ ok: false, reason: "duplicate_reference" });
    expect(await pay(b.student_ref_id, "10", reference)).toEqual({ ok: false, reason: "duplicate_reference" });
  });

  it("returns not_found for unknown ids and for applicants without a fee account", async () => {
    expect(await pay("nope", "10")).toEqual({ ok: false, reason: "not_found" });
    const pending = await prisma.user.create({
      data: {
        email: email("pending"), password_hash: "x", role: "STUDENT", account_status: "PENDING",
        student: { create: { full_name: "P", date_of_birth: new Date("2003-01-01"), academic_year: YEAR, programme_id: programmeId } },
      },
      include: { student: true },
    });
    expect(await pay(pending.student!.id, "10")).toEqual({ ok: false, reason: "not_found" });
  });

  it("concurrent payments can never overpay: only what fits is accepted", async () => {
    const s = await student("race"); // 1000.00 owed
    const results = await Promise.all(Array.from({ length: 8 }, () => pay(s.student_ref_id, "300.00")));
    expect(results.filter((r) => r.ok)).toHaveLength(3); // 3 x 300 = 900; a 4th would pass 1000
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "overpayment")).toBe(true);
    const d = await getPaymentDrawer(s.student_ref_id, AFTER);
    expect(d?.fees).toMatchObject({ paid: 90000, outstanding: 10000 });
  });

  it("concurrent payments with the same reference: exactly one wins", async () => {
    const s = await student("race-ref");
    const reference = ref();
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(s.student_ref_id, "10", reference)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "duplicate_reference")).toBe(true);
    expect(await prisma.payment.count({ where: { reference_number: reference } })).toBe(1);
  });
});

describe("voidPayment", () => {
  it("voids with reason, time and actor, never deleting, and frees the balance", async () => {
    const s = await student("void");
    const reference = ref();
    await pay(s.student_ref_id, "1000.00", reference);
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference_number: reference } });
    const now = new Date("2026-12-15T09:00:00Z");
    expect(await voidPayment({ payment_id: p.id, student_ref_id: s.student_ref_id, reason: "Wrong student", actor_id: staffId, now })).toEqual({ ok: true });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: p.id } });
    expect(after).toMatchObject({ is_active: false, void_reason: "Wrong student", updated_by: staffId });
    expect(after.voided_at?.toISOString()).toBe(now.toISOString());
    expect(after.amount.toString()).toBe("1000"); // untouched: the ledger is append-only

    const d = await getPaymentDrawer(s.student_ref_id, AFTER);
    expect(d?.fees).toMatchObject({ paid: 0, outstanding: 100000, payment_status: "UNPAID", is_overdue: true }); // voiding re-opens it
    expect(d?.payments).toHaveLength(1); // the voided entry is still listed
  });

  it("keeps the reference reserved after voiding", async () => {
    const s = await student("void-ref");
    const reference = ref();
    await pay(s.student_ref_id, "10", reference);
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference_number: reference } });
    await voidPayment({ payment_id: p.id, student_ref_id: s.student_ref_id, reason: "Mistake", actor_id: staffId });
    expect(await pay(s.student_ref_id, "10", reference)).toEqual({ ok: false, reason: "duplicate_reference" });
  });

  it("frees room for a corrected payment (voided money does not count toward the overpayment check)", async () => {
    const s = await student("void-room");
    const first = ref();
    await pay(s.student_ref_id, "1000.00", first);
    expect(await pay(s.student_ref_id, "1.00")).toMatchObject({ ok: false, reason: "overpayment" });
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference_number: first } });
    await voidPayment({ payment_id: p.id, student_ref_id: s.student_ref_id, reason: "Bounced", actor_id: staffId });
    expect(await pay(s.student_ref_id, "1000.00")).toMatchObject({ ok: true, remaining: 0 });
  });

  it("cannot void twice, and exactly one of two simultaneous voids wins", async () => {
    const s = await student("void-twice");
    const reference = ref();
    await pay(s.student_ref_id, "10", reference);
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference_number: reference } });
    const args = { payment_id: p.id, student_ref_id: s.student_ref_id, reason: "Duplicate entry", actor_id: staffId };
    const results = await Promise.all([voidPayment(args), voidPayment(args)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await voidPayment(args)).toEqual({ ok: false, reason: "already_voided" });
  });

  it("refuses a payment id that belongs to a different student, or does not exist", async () => {
    const a = await student("void-a");
    const b = await student("void-b");
    const reference = ref();
    await pay(a.student_ref_id, "10", reference);
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference_number: reference } });
    expect(await voidPayment({ payment_id: p.id, student_ref_id: b.student_ref_id, reason: "Nope", actor_id: staffId })).toEqual({ ok: false, reason: "not_found" });
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).is_active).toBe(true);
    expect(await voidPayment({ payment_id: "nope", student_ref_id: a.student_ref_id, reason: "Nope", actor_id: staffId })).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("ledger queries", () => {
  const ids: Record<string, string> = {};
  beforeAll(async () => {
    // paid / partial / unpaid / overdue-partial across two programmes
    ids.paid = (await student("l-paid")).student_ref_id;
    await pay(ids.paid, "1000.00");
    ids.partial = (await student("l-partial")).student_ref_id;
    await pay(ids.partial, "250.00");
    ids.unpaid = (await student("l-unpaid")).student_ref_id;
    ids.other = (await student("l-other", otherProgrammeId)).student_ref_id;
    ids.voidedOnly = (await student("l-voided")).student_ref_id;
    const ref1 = ref();
    await pay(ids.voidedOnly, "500.00", ref1);
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference_number: ref1 } });
    await voidPayment({ payment_id: p.id, student_ref_id: ids.voidedOnly, reason: "Reversed", actor_id: staffId });
  });

  const names = async (over: Record<string, string>, today = AFTER) =>
    (await listFeeAccounts(q({ limit: "100", ...over }), today)).data.map((r) => r.full_name.replace(`Fee ${run} `, "")).sort();

  it("filters by payment status using active payments only", async () => {
    const only = async (status: string) => (await names({ payment_status: status })).filter((x) => x.startsWith("l-"));
    expect(await only("PAID")).toEqual(["l-paid"]);
    expect(await only("PARTIAL")).toEqual(["l-partial"]);
    expect(await names({ payment_status: "UNPAID" })).toContain("l-voided"); // voided money does not count
    expect(await names({ payment_status: "UNPAID" })).not.toContain("l-paid");
  });

  it("overdue filter = balance above zero AND past the due date", async () => {
    const overdue = await names({ payment_status: "OVERDUE" });
    expect(overdue).toEqual(expect.arrayContaining(["l-partial", "l-unpaid", "l-voided", "l-other"]));
    expect(overdue).not.toContain("l-paid");
    expect(await names({ overdue_only: "true" })).toEqual(overdue);
    expect((await names({ payment_status: "OVERDUE" }, BEFORE)).filter((x) => x.startsWith("l-"))).toEqual([]); // due date itself is not overdue
  });

  it("filters by programme and searches name and Student ID, case-insensitively and without wildcards", async () => {
    expect(await names({ programme_id: otherProgrammeId })).toEqual(["l-other"]);
    const row = (await listFeeAccounts(q({ search: `Fee ${run} l-paid` }), AFTER)).data[0]!;
    expect((await listFeeAccounts(q({ search: row.student_id.toLowerCase() }), AFTER)).data.map((r) => r.student_id)).toEqual([row.student_id]);
    expect((await listFeeAccounts(q({ search: "%" }), AFTER)).meta.total_count).toBe(0); // % is literal, not a wildcard
    expect((await listFeeAccounts(q({ search: "_" }), AFTER)).meta.total_count).toBe(0);
  });

  it("SQL filters agree with the domain rules for every row", async () => {
    const all = (await listFeeAccounts(q({ limit: "100" }), AFTER)).data;
    for (const [status, pred] of [
      ["PAID", (f: (typeof all)[number]["fees"]) => f.payment_status === "PAID"],
      ["PARTIAL", (f: (typeof all)[number]["fees"]) => f.payment_status === "PARTIAL"],
      ["UNPAID", (f: (typeof all)[number]["fees"]) => f.payment_status === "UNPAID"],
      ["OVERDUE", (f: (typeof all)[number]["fees"]) => f.is_overdue],
    ] as const) {
      const sql = (await names({ payment_status: status })).sort();
      const js = all.filter((r) => pred(r.fees)).map((r) => r.full_name.replace(`Fee ${run} `, "")).sort();
      expect(sql, status).toEqual(js);
    }
  });

  it("paginates with the standard meta", async () => {
    const p1 = await listFeeAccounts(q({ limit: "3" }), AFTER);
    expect(p1.meta).toMatchObject({ page: 1, limit: 3, count: 3 });
    const total = p1.meta.total_count;
    const seen = (await Promise.all([1, 2, 3, 4, 5, 6].map((page) => listFeeAccounts(q({ limit: "3", page: String(page) }), AFTER)))).flatMap((p) => p.data.map((r) => r.student_ref_id));
    expect(new Set(seen).size).toBe(total);
  });

  it("ledger totals reflect active payments and overdue balances", async () => {
    const before = await getLedgerSummary(AFTER);
    const beforeEarly = await getLedgerSummary(BEFORE);
    const s = await student("l-extra"); // +1000 billed, all of it overdue after the due date
    const mid = await getLedgerSummary(AFTER);
    expect(mid).toMatchObject({
      billed: before.billed + 100000,
      collected: before.collected,
      overdue_balance: before.overdue_balance + 100000,
      overdue_accounts: before.overdue_accounts + 1,
    });
    await pay(s.student_ref_id, "1000.00");
    expect(await getLedgerSummary(AFTER)).toMatchObject({
      collected: before.collected + 100000,
      overdue_balance: before.overdue_balance,
      overdue_accounts: before.overdue_accounts,
    });
    // on the due date itself the new account is not overdue, so it adds nothing to the overdue figures
    expect((await getLedgerSummary(BEFORE)).overdue_accounts).toBe(beforeEarly.overdue_accounts);
  });

  it("getPaymentDrawer lists voided entries and returns null for unknown or unapproved ids", async () => {
    const d = await getPaymentDrawer(ids.voidedOnly, AFTER);
    expect(d?.payments).toEqual([expect.objectContaining({ is_active: false, void_reason: "Reversed" })]);
    expect(await getPaymentDrawer("nope")).toBeNull();
  });
});
