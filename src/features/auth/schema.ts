import { z } from "zod";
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
