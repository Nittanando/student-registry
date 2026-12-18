import { z } from "zod";
import { paginationSchema } from "@/shared/lib/pagination";
import { CLASSIFICATIONS, WITHHOLD_REASON_MAX } from "./domain";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const truthy = (v: unknown) => v === "1" || v === "true" || v === "on";

/** URL params for /staff/marksheet. Garbage values fall back to defaults instead of throwing. */
export const marksheetQuerySchema = paginationSchema.extend({
  assessment_id: z.preprocess(blankToUndefined, z.string().max(64).optional().catch(undefined)),
  /** Narrows the assessment picker to one programme (spec filter). */
  programme_id: z.preprocess(blankToUndefined, z.string().max(64).optional().catch(undefined)),
  classification: z.preprocess(blankToUndefined, z.enum(CLASSIFICATIONS as unknown as [string, ...string[]]).optional().catch(undefined)),
  is_published: z.preprocess(blankToUndefined, z.enum(["true", "false"]).optional().catch(undefined)),
  fee_hold: z.preprocess(truthy, z.boolean().catch(false)).default(false),
  /** `?drawer=grade&id=<student ref id>` */
  drawer: z.enum(["grade"]).optional().catch(undefined),
  id: z.string().max(64).optional().catch(undefined),
  notice: z.enum(["saved", "bulk", "not_found"]).optional().catch(undefined),
  n: z.coerce.number().int().min(0).max(100000).optional().catch(undefined),
});
export type MarksheetQuery = z.infer<typeof marksheetQuerySchema>;

export const gradeFormSchema = z.object({
  assessment_id: z.string().trim().min(1).max(64),
  student_ref_id: z.string().trim().min(1).max(64),
  score: z.string().max(10),
  visibility: z.enum(["published", "withheld"]),
  withhold_reason: z.string().max(1000).optional(),
  confirm_fee_hold: z.preprocess(truthy, z.boolean()).default(false),
  next_id: z.preprocess(blankToUndefined, z.string().max(64).optional()),
  return_to: z.string().max(2000).default("/staff/marksheet"),
});

export const withholdReasonSchema = z.string().trim().max(WITHHOLD_REASON_MAX, `Reason must be at most ${WITHHOLD_REASON_MAX} characters.`);

export const bulkPublishSchema = z.object({
  assessment_id: z.string().trim().min(1).max(64),
  return_to: z.string().max(2000).default("/staff/marksheet"),
});
