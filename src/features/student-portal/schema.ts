import { z } from "zod";
import { paginationSchema } from "@/shared/lib/pagination";
import { CLASSIFICATIONS } from "@/features/marksheet/domain";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Student-facing lists. Garbage values fall back to defaults. There is deliberately NO student id param: the owner comes from the session. */
export const myFeesQuerySchema = paginationSchema;
export const myMarksheetQuerySchema = paginationSchema.extend({
  classification: z.preprocess(blankToUndefined, z.enum(CLASSIFICATIONS as unknown as [string, ...string[]]).optional().catch(undefined)),
});
export const myAssessmentsQuerySchema = paginationSchema.extend({
  status: z.preprocess(blankToUndefined, z.enum(["OPEN", "SUBMITTED", "PAST_DEADLINE"]).optional().catch(undefined)),
  /** `?drawer=submit&id=<assessment id>` */
  drawer: z.enum(["submit"]).optional().catch(undefined),
  id: z.string().max(64).optional().catch(undefined),
  notice: z.enum(["uploaded", "replaced"]).optional().catch(undefined),
});
export type MyFeesQuery = z.infer<typeof myFeesQuerySchema>;
export type MyMarksheetQuery = z.infer<typeof myMarksheetQuerySchema>;
export type MyAssessmentsQuery = z.infer<typeof myAssessmentsQuerySchema>;
