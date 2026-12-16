"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors } from "@/features/auth/schema";
import { fromMinor } from "@/shared/lib/money";
import { formatCurrency } from "@/shared/lib/utils";
import { requireStaff } from "@/shared/lib/session";
import { buildHref, parseReturnTo } from "@/shared/lib/url";
import { parseScore } from "./domain";
import { bulkPublishSchema, gradeFormSchema, withholdReasonSchema } from "./schema";
import { bulkPublishEligible, saveGrade } from "./service";

const PATH = "/staff/marksheet";

export interface GradeFormState {
  error?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
}

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

/** Saves a grade. `intent=next` continues with the next student in the list the page rendered. */
export async function saveGradeAction(_prev: GradeFormState, fd: FormData): Promise<GradeFormState> {
  const actor = await requireStaff();
  const raw = {
    assessment_id: text(fd, "assessment_id"),
    student_ref_id: text(fd, "student_ref_id"),
    score: text(fd, "score"),
    visibility: text(fd, "visibility"),
    withhold_reason: text(fd, "withhold_reason"),
    confirm_fee_hold: text(fd, "confirm_fee_hold"),
    next_id: text(fd, "next_id"),
    return_to: text(fd, "return_to"),
  };
  const values = { score: raw.score, visibility: raw.visibility, withhold_reason: raw.withhold_reason, confirm_fee_hold: raw.confirm_fee_hold };
  const params = parseReturnTo(raw.return_to, PATH) ?? {};

  const parsed = gradeFormSchema.safeParse(raw);
  if (!parsed.success) return { error: "Something was wrong with that request. Reload and try again.", values };
  const fields: Record<string, string> = {};
  const score = parseScore(parsed.data.score);
  if (!score.ok) fields.score = score.message;
  const reason = withholdReasonSchema.safeParse(parsed.data.withhold_reason ?? "");
  if (!reason.success) Object.assign(fields, { withhold_reason: fieldErrors(reason.error).form ?? reason.error.issues[0]?.message ?? "Invalid reason." });
  if (Object.keys(fields).length || !score.ok) return { fields, values };

  const r = await saveGrade({
    assessment_id: parsed.data.assessment_id,
    student_ref_id: parsed.data.student_ref_id,
    score: score.score,
    is_published: parsed.data.visibility === "published",
    withhold_reason: parsed.data.withhold_reason,
    confirm_fee_hold: parsed.data.confirm_fee_hold,
    actor_id: actor.id,
  });
  if (!r.ok) {
    if (r.reason === "fee_hold_unconfirmed") {
      return {
        fields: { confirm_fee_hold: `This student has an overdue balance of ${formatCurrency(fromMinor(r.outstanding ?? 0))}. Tick the box to publish anyway.` },
        values,
      };
    }
    return { error: "That student or assessment could not be found.", values };
  }
  revalidatePath(PATH);
  const goNext = text(fd, "intent") === "next" && parsed.data.next_id;
  redirect(buildHref(PATH, params, { drawer: "grade", id: goNext ? parsed.data.next_id : parsed.data.student_ref_id, notice: "saved", n: undefined }));
}

export async function bulkPublishAction(fd: FormData): Promise<void> {
  const actor = await requireStaff();
  const parsed = bulkPublishSchema.safeParse({ assessment_id: text(fd, "assessment_id"), return_to: text(fd, "return_to") });
  const params = parseReturnTo(text(fd, "return_to"), PATH) ?? {};
  if (!parsed.success) redirect(buildHref(PATH, params, { notice: "not_found", drawer: undefined, id: undefined }));
  const r = await bulkPublishEligible({ assessment_id: parsed.data.assessment_id, actor_id: actor.id });
  revalidatePath(PATH);
  redirect(buildHref(PATH, params, r.ok ? { notice: "bulk", n: r.published, drawer: undefined, id: undefined } : { notice: "not_found", drawer: undefined, id: undefined }));
}
