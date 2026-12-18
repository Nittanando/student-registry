/**
 * Demo data seed. Idempotent: safe to run repeatedly (everything is an upsert keyed on a
 * unique field). Refuses to run in production. Other features extend this file as they land.
 *
 *   npx prisma db seed
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { DEMO_PASSWORDS } from "../src/features/auth/demo-data";

if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed demo data in production.");
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }, { schema: "public" }) });
const hash = (p: string) => bcrypt.hash(p, 12);
const date = (s: string) => new Date(`${s}T00:00:00.000Z`);

const PROGRAMMES = [
  { code: "BSC-CS", name: "BSc Computer Science", tuition_fee: "9250.00" },
  { code: "BSC-SE", name: "BSc Software Engineering", tuition_fee: "9250.00" },
  { code: "MSC-DS", name: "MSc Data Science", tuition_fee: "11500.00" },
  { code: "BA-FIN", name: "BA Accounting & Finance", tuition_fee: "9250.00" },
];

async function seedStudent(opts: {
  email: string;
  password: string;
  status: "ACTIVE" | "PENDING" | "REJECTED";
  rejection_reason?: string;
  student_id: string | null;
  full_name: string;
  date_of_birth: string;
  programme_id: string;
  fee?: { total: string; due: string; payments: { amount: string; date: string; ref: string }[] };
}) {
  const password_hash = await hash(opts.password);
  const user = await prisma.user.upsert({
    where: { email: opts.email },
    update: { password_hash, account_status: opts.status, rejection_reason: opts.rejection_reason ?? null, is_active: true },
    create: {
      email: opts.email,
      password_hash,
      role: "STUDENT",
      account_status: opts.status,
      rejection_reason: opts.rejection_reason ?? null,
    },
  });
  const student = await prisma.student.upsert({
    where: { user_id: user.id },
    update: { student_id: opts.student_id, full_name: opts.full_name, programme_id: opts.programme_id },
    create: {
      user_id: user.id,
      student_id: opts.student_id,
      full_name: opts.full_name,
      date_of_birth: date(opts.date_of_birth),
      academic_year: 2026,
      enrolment_status: "ENROLLED",
      programme_id: opts.programme_id,
    },
  });
  if (opts.fee) {
    const account = await prisma.feeAccount.upsert({
      where: { student_ref_id: student.id },
      update: { total_amount: opts.fee.total, due_date: date(opts.fee.due) },
      create: { student_ref_id: student.id, total_amount: opts.fee.total, due_date: date(opts.fee.due) },
    });
    for (const p of opts.fee.payments) {
      await prisma.payment.upsert({
        where: { reference_number: p.ref },
        update: {},
        create: { fee_account_id: account.id, amount: p.amount, payment_date: date(p.date), reference_number: p.ref },
      });
    }
  }
}

const DAY = 86_400_000;

/** A tiny but real, valid one-page PDF, so seeded submissions are genuine downloadable files. */
function samplePdf(title: string): Buffer {
  const text = title.replace(/[()\\]/g, "");
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const classify = (score: number) => (score >= 70 ? "DISTINCTION" : score >= 60 ? "MERIT" : score >= 40 ? "PASS" : "FAIL") as "DISTINCTION" | "MERIT" | "PASS" | "FAIL";

interface DemoAssessment {
  module: string;
  title: string;
  programme: string;
  /** Days from now (negative = already past). Only used when the assessment is first created. */
  days: number;
  work?: { student_id: string; late?: boolean; file_name: string };
  grade?: { student_id: string; score: number; published: boolean; reason?: string };
}

const DEMO_ASSESSMENTS: DemoAssessment[] = [
  // David Chen (BSC-CS, fees fully paid)
  { module: "CS100 - Programming Fundamentals", title: "Final Project", programme: "BSC-CS", days: -45, work: { student_id: "SMS-2026-0001", file_name: "david_chen_cs100_project.pdf" }, grade: { student_id: "SMS-2026-0001", score: 91, published: true } },
  { module: "CS101 - Database Systems", title: "Coursework 1", programme: "BSC-CS", days: -30, work: { student_id: "SMS-2026-0001", file_name: "david_chen_cs101_cw1.pdf" }, grade: { student_id: "SMS-2026-0001", score: 85, published: true } },
  { module: "CS103 - Operating Systems", title: "Lab 2", programme: "BSC-CS", days: -20, work: { student_id: "SMS-2026-0001", file_name: "david_chen_cs103_lab2.pdf" }, grade: { student_id: "SMS-2026-0001", score: 68, published: true } },
  { module: "CS105 - Computer Networks", title: "Network Report", programme: "BSC-CS", days: -10, work: { student_id: "SMS-2026-0001", late: true, file_name: "david_chen_cs105_report.pdf" }, grade: { student_id: "SMS-2026-0001", score: 45, published: false, reason: "Awaiting moderation" } },
  { module: "CS102 - Algorithms & Complexity", title: "Complexity Analysis", programme: "BSC-CS", days: 4 },
  { module: "CS104 - Graph Theory", title: "Problem Set 2: Graph Algorithms", programme: "BSC-CS", days: 8 },
  // Priya Nair (BSC-SE, overdue balance: her results are held)
  { module: "SE201 - Software Testing", title: "Testing Coursework", programme: "BSC-SE", days: -25, work: { student_id: "SMS-2026-0002", file_name: "priya_nair_se201_coursework.pdf" }, grade: { student_id: "SMS-2026-0002", score: 72, published: false, reason: "Withheld due to overdue tuition balance" } },
  { module: "SE202 - Agile Practice", title: "Sprint Report", programme: "BSC-SE", days: -12, work: { student_id: "SMS-2026-0002", late: true, file_name: "priya_nair_se202_sprint.pdf" }, grade: { student_id: "SMS-2026-0002", score: 38, published: false, reason: "Withheld due to overdue tuition balance" } },
  { module: "SE203 - Design Patterns", title: "Pattern Catalogue", programme: "BSC-SE", days: 6 },
];

async function seedAssessments(programmes: Record<string, string>) {
  const dir = path.resolve(process.env.UPLOAD_DIR || "./uploads");
  mkdirSync(dir, { recursive: true });
  const now = Date.now();
  let files = 0;
  for (const d of DEMO_ASSESSMENTS) {
    // No natural unique key: find by programme + module + title, and create only when missing.
    let a = await prisma.assessment.findFirst({ where: { programme_id: programmes[d.programme], module: d.module, title: d.title } });
    if (!a) {
      a = await prisma.assessment.create({
        data: { programme_id: programmes[d.programme], module: d.module, title: d.title, deadline: new Date(now + d.days * DAY) },
      });
    }
    const idOf = async (sid: string) => (await prisma.student.findUniqueOrThrow({ where: { student_id: sid }, select: { id: true } })).id;
    if (d.work) {
      const student_ref_id = await idOf(d.work.student_id);
      const existing = await prisma.submission.findUnique({ where: { student_ref_id_assessment_id: { student_ref_id, assessment_id: a.id } } });
      if (!existing) {
        const stored = `${randomUUID()}.pdf`;
        writeFileSync(path.join(dir, stored), samplePdf(`${d.module} - ${d.title}`), { mode: 0o600, flag: "wx" });
        files++;
        await prisma.submission.create({
          data: {
            student_ref_id,
            assessment_id: a.id,
            file_name: d.work.file_name,
            stored_path: stored,
            is_late: d.work.late === true,
            submitted_at: new Date(a.deadline.getTime() + (d.work.late ? 3 * 3_600_000 : -2 * DAY)),
          },
        });
      }
    }
    if (d.grade) {
      const student_ref_id = await idOf(d.grade.student_id);
      const data = { score: d.grade.score, classification: classify(d.grade.score), is_published: d.grade.published, withhold_reason: d.grade.published ? null : (d.grade.reason ?? null) };
      await prisma.grade.upsert({
        where: { student_ref_id_assessment_id: { student_ref_id, assessment_id: a.id } },
        update: {},
        create: { student_ref_id, assessment_id: a.id, ...data },
      });
    }
  }
  return { assessments: DEMO_ASSESSMENTS.length, files };
}

async function main() {
  const programmes: Record<string, string> = {};
  for (const p of PROGRAMMES) {
    const row = await prisma.programme.upsert({ where: { code: p.code }, update: { name: p.name, tuition_fee: p.tuition_fee }, create: p });
    programmes[p.code] = row.id;
  }

  const staffHash = await hash(DEMO_PASSWORDS.staff);
  await prisma.user.upsert({
    where: { email: "staff@registry.edu" },
    update: { password_hash: staffHash, account_status: "ACTIVE", is_active: true },
    create: { email: "staff@registry.edu", password_hash: staffHash, role: "STAFF", account_status: "ACTIVE" },
  });

  await seedStudent({
    email: "david.chen@student.edu",
    password: DEMO_PASSWORDS.student,
    status: "ACTIVE",
    student_id: "SMS-2026-0001",
    full_name: "David Chen",
    date_of_birth: "2003-05-21",
    programme_id: programmes["BSC-CS"],
    fee: {
      total: "9250.00",
      due: "2026-09-30",
      payments: [
        { amount: "4625.00", date: "2026-08-20", ref: "PAY-2026-0001" },
        { amount: "4625.00", date: "2026-09-15", ref: "PAY-2026-0002" },
      ],
    },
  });

  // Overdue: balance 4,500.00 and the due date has passed.
  await seedStudent({
    email: "priya.nair@student.edu",
    password: DEMO_PASSWORDS.student,
    status: "ACTIVE",
    student_id: "SMS-2026-0002",
    full_name: "Priya Nair",
    date_of_birth: "2002-11-03",
    programme_id: programmes["BSC-SE"],
    fee: {
      total: "9250.00",
      due: "2026-01-15",
      payments: [{ amount: "4750.00", date: "2026-01-05", ref: "PAY-2026-0003" }],
    },
  });

  await seedStudent({
    email: "unapproved@student.edu",
    password: DEMO_PASSWORDS.pending,
    status: "PENDING",
    student_id: null,
    full_name: "Amina Al-Mansoor",
    date_of_birth: "2003-08-14",
    programme_id: programmes["BSC-CS"],
  });

  await seedStudent({
    email: "rejected@student.edu",
    password: DEMO_PASSWORDS.pending,
    status: "REJECTED",
    rejection_reason: "Could not verify date of birth against supplied documents.",
    student_id: null,
    full_name: "Omar Haddad",
    date_of_birth: "2001-02-09",
    programme_id: programmes["MSC-DS"],
  });

  // Next generated ID for 2026 is SMS-2026-0003. Never lower an existing counter.
  await prisma.studentIdCounter.upsert({
    where: { academic_year: 2026 },
    update: {},
    create: { academic_year: 2026, last_sequence: 2 },
  });

  const demo = await seedAssessments(programmes);

  console.log(`Seeded: 4 programmes, 1 staff, 2 active students, 1 pending, 1 rejected, ${demo.assessments} assessments (${demo.files} new files in ${process.env.UPLOAD_DIR || "./uploads"}).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
