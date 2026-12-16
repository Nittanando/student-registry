/**
 * Demo data seed. Idempotent: safe to run repeatedly (everything is an upsert keyed on a
 * unique field). Refuses to run in production. Other features extend this file as they land.
 *
 *   npx prisma db seed
 */
import "dotenv/config";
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

  console.log("Seeded: 4 programmes, 1 staff, 2 active students, 1 pending, 1 rejected.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
