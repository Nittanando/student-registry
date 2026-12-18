import { z } from "zod";
import { paginationSchema } from "@/shared/lib/pagination";
import {
  PASSWORD_MAX_LENGTH,
  isPlausibleDateOfBirth,
  parseDateOnly,
  passwordPolicyError,
  normalizeEmail,
} from "./domain";

/** Keys are snake_case, matching form field names and the rest of the app. */

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your email or Student ID.").max(254),
  password: z.string().min(1, "Enter your password.").max(PASSWORD_MAX_LENGTH * 4),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    full_name: z.string().trim().min(2, "Enter your full name.").max(100),
    email: z.string().trim().max(254).pipe(z.email("Enter a valid email address.")).transform(normalizeEmail),
    date_of_birth: z
      .string()
      .trim()
      .transform((v, ctx) => {
        const d = parseDateOnly(v);
        if (!d || !isPlausibleDateOfBirth(d)) {
          ctx.addIssue({ code: "custom", message: "Enter a valid date of birth." });
          return z.NEVER;
        }
        return d;
      }),
    academic_year: z.coerce.number().int().min(2000).max(2100),
    programme_id: z.string().trim().min(1, "Select a programme."),
    password: z.string().max(1000),
    confirm_password: z.string().max(1000),
  })
  .superRefine((v, ctx) => {
    const problem = passwordPolicyError(v.password);
    if (problem) ctx.addIssue({ code: "custom", path: ["password"], message: problem });
    if (v.password !== v.confirm_password) {
      ctx.addIssue({ code: "custom", path: ["confirm_password"], message: "Passwords do not match." });
    }
  });
export type RegisterInput = z.infer<typeof registerSchema>;

/** Flattens Zod issues to `{ field: first message }` for form display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

// ───────────── Approval queue (/staff/approvals) ─────────────

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** URL params for the queue. Garbage values fall back to defaults instead of throwing. */
export const approvalsQuerySchema = paginationSchema.extend({
  account_status: z.enum(["PENDING", "REJECTED"]).catch("PENDING").default("PENDING"),
  programme_id: z.preprocess(blankToUndefined, z.string().max(64).optional().catch(undefined)),
  /** Right-hand drawer state: `?drawer=view&id=<user_id>`. */
  drawer: z.enum(["view"]).optional().catch(undefined),
  id: z.string().max(64).optional().catch(undefined),
  notice: z.enum(["approved", "rejected", "already_processed"]).optional().catch(undefined),
  sid: z.string().max(32).optional().catch(undefined),
});
export type ApprovalsQuery = z.infer<typeof approvalsQuerySchema>;

export const REJECTION_REASON_MAX = 500;

export const decisionSchema = z.object({
  user_id: z.string().trim().min(1).max(64),
  return_to: z.string().max(2000).default("/staff/approvals"),
  reason: z
    .string()
    .trim()
    .max(REJECTION_REASON_MAX, `Reason must be at most ${REJECTION_REASON_MAX} characters.`)
    .optional(),
});
