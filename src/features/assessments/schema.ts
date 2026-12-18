import { z } from "zod";
import { paginationSchema } from "@/shared/lib/pagination";
import { parseDeadline } from "./domain";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const SUBMISSION_FILTERS = ["all", "ontime", "late", "missing"] as const;
export type SubmissionFilter = (typeof SUBMISSION_FILTERS)[number];

/** URL params for /staff/assessments. Garbage values fall back to defaults instead of throwing. */
export const assessmentsQuerySchema = paginationSchema
  .extend({
  programme_id: z.preprocess(blankToUndefined, z.string().max(64).optional().catch(undefined)),
  status: z.preprocess(blankToUndefined, z.enum(["OPEN", "PAST_DEADLINE"]).optional().catch(undefined)),
  /** `?drawer=view|edit&id=<assessment id>` or `?drawer=create`. */
  drawer: z.enum(["view", "edit", "create"]).optional().catch(undefined),
  id: z.string().max(64).optional().catch(undefined),
  /** Submissions inspector: filter pill, student search and its own 1-indexed page. */
  filter: z.enum(SUBMISSION_FILTERS).catch("all").default("all"),
  /** Spec filter name: `is_late=true` means `filter=late`, `is_late=false` means `filter=ontime`. */
  is_late: z.enum(["true", "false"]).optional().catch(undefined),
  sq: z.preprocess(blankToUndefined, z.string().trim().max(100).optional().catch(undefined)),
  spage: z.coerce.number().int().min(1).max(100000).catch(1).default(1),
  notice: z.enum(["created", "updated", "not_found"]).optional().catch(undefined),
  })
  .transform((q) => ({
    ...q,
    filter: q.filter === "all" && q.is_late ? (q.is_late === "true" ? ("late" as const) : ("ontime" as const)) : q.filter,
  }));
export type AssessmentsQuery = z.infer<typeof assessmentsQuerySchema>;

export const assessmentFormSchema = z.object({
  title: z.string().trim().min(3, "Enter a title (at least 3 characters).").max(150, "Title must be at most 150 characters."),
  module: z.string().trim().min(2, "Enter the module, e.g. CS101 - Database Systems.").max(80, "Module must be at most 80 characters."),
  programme_id: z.string().trim().min(1, "Select a programme."),
  deadline: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const d = parseDeadline(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message: "Enter a valid deadline." });
        return z.NEVER;
      }
      return d;
    }),
});

export const updateAssessmentSchema = assessmentFormSchema.extend({ id: z.string().trim().min(1).max(64) });
