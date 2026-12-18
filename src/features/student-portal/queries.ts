import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { summarizeFees, type FeeSummary } from "@/features/fees/domain";
import { classify, type Classification } from "@/features/marksheet/domain";
import { buildPage, toSkipTake, type Paginated } from "@/shared/lib/pagination";
import { prisma } from "@/shared/lib/prisma";
import { averageScore, mySubmissionStatus, overallStanding, type SubmissionStatus } from "./domain";
import type { MyAssessmentsQuery, MyFeesQuery, MyMarksheetQuery } from "./schema";

/**
 * Every function here takes the student's primary key from the SESSION (never from the URL or a
 * form) and scopes every read to it, so one student can never reach another's data.
 */

// ───────────── Fees ─────────────

export interface MyPayment {
  id: string;
  payment_date: Date;
  reference_number: string;
  amount: string;
}
export interface MyFees {
  programme_code: string;
  programme_name: string;
  academic_year: number;
  due_date: Date;
  fees: FeeSummary;
  active_payment_count: number;
  payments: Paginated<MyPayment>;
}

/** Only ACTIVE payments are returned: voided entries, and their staff-only reasons, are never shown to students. */
export async function getMyFees(studentRefId: string, q: MyFeesQuery, today = new Date()): Promise<MyFees | null> {
  const s = await prisma.student.findFirst({
    where: { id: studentRefId, is_active: true, fee_account: { is: { is_active: true } } },
    select: {
      academic_year: true,
      programme: { select: { code: true, name: true } },
      fee_account: { select: { id: true, total_amount: true, due_date: true } },
    },
  });
  if (!s?.fee_account) return null;
  const fa = s.fee_account;
  const where: Prisma.PaymentWhereInput = {
    fee_account_id: fa.id,
    is_active: true,
    ...(q.search ? { reference_number: { contains: q.search, mode: "insensitive" } } : {}),
  };
  const [all, total, rows] = await Promise.all([
    prisma.payment.findMany({ where: { fee_account_id: fa.id, is_active: true }, select: { amount: true } }),
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: [{ payment_date: "desc" }, { created_at: "desc" }],
      ...toSkipTake(q),
      select: { id: true, payment_date: true, reference_number: true, amount: true },
    }),
  ]);
  return {
    programme_code: s.programme.code,
    programme_name: s.programme.name,
    academic_year: s.academic_year,
    due_date: fa.due_date,
    fees: summarizeFees({ total_amount: fa.total_amount, payments: all.map((p) => p.amount), due_date: fa.due_date, today }),
    active_payment_count: all.length,
    payments: buildPage(rows.map((r) => ({ ...r, amount: r.amount.toString() })), total, q),
  };
}

// ───────────── Marksheet ─────────────

export interface MyResult {
  id: string;
  module_code: string;
  module_name: string;
  assessment_title: string;
  score: number;
  classification: Classification;
  /** `Grade.updated_at`: the model has no separate published-at column. */
  updated_at: Date;
}
export interface MyMarksheet {
  rows: Paginated<MyResult>;
  published_count: number;
  withheld_count: number;
  average: number | null;
  standing: Classification | null;
}

const splitModule = (m: string) => {
  const i = m.indexOf(" - ");
  return i === -1 ? { code: m, name: m } : { code: m.slice(0, i), name: m.slice(i + 3) };
};

/**
 * Published results only. Withheld or unpublished grades are never selected: not their score,
 * classification or reason. The student only learns HOW MANY are withheld.
 */
export async function getMyMarksheet(studentRefId: string, q: MyMarksheetQuery): Promise<MyMarksheet> {
  const mine: Prisma.GradeWhereInput = { student_ref_id: studentRefId, is_active: true, assessment: { is_active: true } };
  const published: Prisma.GradeWhereInput = { ...mine, is_published: true };
  const filtered: Prisma.GradeWhereInput = {
    ...published,
    ...(q.classification ? { classification: q.classification as Classification } : {}),
    ...(q.search
      ? { assessment: { is_active: true, OR: [{ title: { contains: q.search, mode: "insensitive" } }, { module: { contains: q.search, mode: "insensitive" } }] } }
      : {}),
  };
  const [scores, withheld, total, rows] = await Promise.all([
    prisma.grade.findMany({ where: published, select: { score: true } }),
    prisma.grade.count({ where: { ...mine, is_published: false } }),
    prisma.grade.count({ where: filtered }),
    prisma.grade.findMany({
      where: filtered,
      orderBy: [{ updated_at: "desc" }, { id: "asc" }],
      ...toSkipTake(q),
      select: { id: true, score: true, classification: true, updated_at: true, assessment: { select: { module: true, title: true } } },
    }),
  ]);
  const average = averageScore(scores.map((s) => s.score));
  return {
    rows: buildPage(
      rows.map((r) => {
        const m = splitModule(r.assessment.module);
        return { id: r.id, module_code: m.code, module_name: m.name, assessment_title: r.assessment.title, score: r.score, classification: classify(r.score), updated_at: r.updated_at };
      }),
      total,
      q,
    ),
    published_count: scores.length,
    withheld_count: withheld,
    average,
    standing: overallStanding(average),
  };
}

// ───────────── Assessments ─────────────

export interface MyAssessment {
  id: string;
  module_code: string;
  module_name: string;
  title: string;
  deadline: Date;
  is_open: boolean;
  status: SubmissionStatus;
  submission: null | { id: string; file_name: string; submitted_at: Date; is_late: boolean };
  /** Mirrors the service rules: ENROLLED only; replace until the deadline; a first late submission is allowed. */
  can_submit: boolean;
}

const submissionSelect = { id: true, file_name: true, submitted_at: true, is_late: true } as const;

function toMyAssessment(
  a: { id: string; title: string; module: string; deadline: Date; submissions: { id: string; file_name: string; submitted_at: Date; is_late: boolean }[] },
  student: { enrolment_status: string },
  now: Date,
): MyAssessment {
  const m = splitModule(a.module);
  const sub = a.submissions[0] ?? null;
  const is_open = a.deadline > now;
  return {
    id: a.id,
    module_code: m.code,
    module_name: m.name,
    title: a.title,
    deadline: a.deadline,
    is_open,
    status: mySubmissionStatus(sub),
    submission: sub,
    can_submit: student.enrolment_status === "ENROLLED" && (sub === null || is_open),
  };
}

/** One assessment of the student's own programme (for the submit drawer), or null. */
export async function getMyAssessment(
  student: { id: string; programme_id: string; enrolment_status: string },
  assessmentId: string,
  now = new Date(),
): Promise<MyAssessment | null> {
  const a = await prisma.assessment.findFirst({
    where: { id: assessmentId, programme_id: student.programme_id, is_active: true },
    select: { id: true, title: true, module: true, deadline: true, submissions: { where: { student_ref_id: student.id, is_active: true }, select: submissionSelect, take: 1 } },
  });
  return a ? toMyAssessment(a, student, now) : null;
}

/** Active assessments of the student's own programme, with the student's own submission (if any). */
export async function getMyAssessments(
  student: { id: string; programme_id: string; enrolment_status: string },
  q: MyAssessmentsQuery,
  now = new Date(),
): Promise<Paginated<MyAssessment>> {
  const where: Prisma.AssessmentWhereInput = {
    programme_id: student.programme_id,
    is_active: true,
    ...(q.status === "OPEN" ? { deadline: { gt: now } } : q.status === "PAST_DEADLINE" ? { deadline: { lte: now } } : {}),
    ...(q.status === "SUBMITTED" ? { submissions: { some: { student_ref_id: student.id, is_active: true } } } : {}),
    ...(q.search ? { OR: [{ title: { contains: q.search, mode: "insensitive" } }, { module: { contains: q.search, mode: "insensitive" } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.assessment.count({ where }),
    prisma.assessment.findMany({
      where,
      orderBy: [{ deadline: "asc" }, { id: "asc" }],
      ...toSkipTake(q),
      select: {
        id: true,
        title: true,
        module: true,
        deadline: true,
        submissions: { where: { student_ref_id: student.id, is_active: true }, select: submissionSelect, take: 1 },
      },
    }),
  ]);
  return buildPage(
    rows.map((a) => toMyAssessment(a, student, now)),
    total,
    q,
  );
}

// ───────────── Overview ─────────────

export interface Overview {
  fees: { fees: FeeSummary; due_date: Date; programme_name: string; academic_year: number } | null;
  /** Open assessments the student has not submitted for, soonest deadline first. */
  action_required: { id: string; module_code: string; title: string; deadline: Date }[];
  action_total: number;
  recent_results: MyResult[];
}

export async function getOverview(
  student: { id: string; programme_id: string; enrolment_status: string },
  now = new Date(),
): Promise<Overview> {
  // Only ENROLLED students can submit work, so only they are asked to.
  const canSubmit = student.enrolment_status === "ENROLLED";
  const open: Prisma.AssessmentWhereInput = {
    programme_id: student.programme_id,
    is_active: true,
    deadline: { gt: now },
    submissions: { none: { student_ref_id: student.id, is_active: true } },
  };
  const [fa, action_total, action, results] = await Promise.all([
    getMyFees(student.id, { page: 1, limit: 1, search: undefined } as MyFeesQuery, now),
    canSubmit ? prisma.assessment.count({ where: open }) : Promise.resolve(0),
    canSubmit ? prisma.assessment.findMany({ where: open, orderBy: [{ deadline: "asc" }, { id: "asc" }], take: 3, select: { id: true, module: true, title: true, deadline: true } }) : Promise.resolve([]),
    getMyMarksheet(student.id, { page: 1, limit: 3, search: undefined, classification: undefined } as MyMarksheetQuery),
  ]);
  return {
    fees: fa ? { fees: fa.fees, due_date: fa.due_date, programme_name: fa.programme_name, academic_year: fa.academic_year } : null,
    action_required: action.map((a) => ({ id: a.id, module_code: splitModule(a.module).code, title: a.title, deadline: a.deadline })),
    action_total,
    recent_results: results.rows.data,
  };
}
