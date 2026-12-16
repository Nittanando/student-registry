import { z } from "zod";
import { normalizeEmail, parseDateOnly, isPlausibleDateOfBirth, passwordPolicyError } from "@/features/auth/domain";
import { paginationSchema } from "@/shared/lib/pagination";

export const ENROLMENT_STATUSES = ["ENROLLED", "DEFERRED", "WITHDRAWN", "COMPLETED"] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** URL params for /staff/students. Garbage values fall back to defaults instead of throwing. */
export const studentsQuerySchema = paginationSchema.extend({
  programme_id: z.preprocess(blankToUndefined, z.string().max(64).optional().catch(undefined)),
  academic_year: z.preprocess(blankToUndefined, z.coerce.number().int().min(2000).max(2100).optional().catch(undefined)),
  enrolment_status: z.preprocess(blankToUndefined, z.enum(ENROLMENT_STATUSES).optional().catch(undefined)),
  /** Right-hand drawer: `?drawer=view|edit&id=<student ref id>` or `?drawer=create`. */
  drawer: z.enum(["view", "edit", "create"]).optional().catch(undefined),
  id: z.string().max(64).optional().catch(undefined),
  notice: z.enum(["created", "updated", "status_updated", "not_found"]).optional().catch(undefined),
  sid: z.string().max(32).optional().catch(undefined),
});
export type StudentsQuery = z.infer<typeof studentsQuerySchema>;

const fullName = z.string().trim().min(2, "Enter the full name.").max(100);
const email = z.string().trim().max(254).pipe(z.email("Enter a valid email address.")).transform(normalizeEmail);
const dob = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const d = parseDateOnly(v);
    if (!d || !isPlausibleDateOfBirth(d)) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date of birth." });
      return z.NEVER;
    }
    return d;
  });

export const createStudentSchema = z.object({
  full_name: fullName,
  email,
  date_of_birth: dob,
  academic_year: z.coerce.number().int().min(2000).max(2100),
  programme_id: z.string().trim().min(1, "Select a programme."),
  password: z.string().max(1000).superRefine((v, ctx) => {
    const problem = passwordPolicyError(v);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
});
export type CreateStudentInput = z.infer<typeof createStudentSchema>;

/** Programme and academic year are fixed after enrolment: they drive the Student ID and the fee. */
export const updateStudentSchema = z.object({
  id: z.string().trim().min(1).max(64),
  full_name: fullName,
  email,
  date_of_birth: dob,
});
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;

export const statusChangeSchema = z.object({
  id: z.string().trim().min(1).max(64),
  enrolment_status: z.enum(ENROLMENT_STATUSES),
  return_to: z.string().max(2000).default("/staff/students"),
});
