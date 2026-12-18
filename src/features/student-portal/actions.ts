"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { UPLOAD_ERROR_MESSAGES, maxFileBytes } from "@/features/assessments/domain";
import { submitWork } from "@/features/assessments/service";
import { requireStudent } from "@/shared/lib/session";
import { buildHref, parseReturnTo } from "@/shared/lib/url";

const PATH = "/student/assessments";

export interface SubmitFormState {
  error?: string;
  /** Changes on every refusal so the form can remount: React resets the real file input, and the UI must reset with it. */
  attempt?: string;
}

const refuse = (error: string): SubmitFormState => ({ error, attempt: Math.random().toString(36).slice(2) });

const formSchema = z.object({
  assessment_id: z.string().trim().min(1).max(64),
  return_to: z.string().max(2000).default(PATH),
});

const MESSAGES = {
  not_found: "That assessment could not be found.",
  not_enrolled: "Only enrolled students can submit work.",
  wrong_programme: "That assessment is not part of your programme.",
  resubmission_closed: "The deadline has passed, so your existing submission can no longer be replaced.",
} as const;

/**
 * Student upload. The student is ALWAYS the signed-in one (from the session); the only identifier
 * taken from the form is the assessment, and the service re-checks it belongs to the student's
 * programme. The file is size-checked from `File.size` BEFORE it is read into memory, then validated
 * from its real bytes by the service.
 */
export async function submitWorkAction(_prev: SubmitFormState, fd: FormData): Promise<SubmitFormState> {
  const { student } = await requireStudent();
  const parsed = formSchema.safeParse({ assessment_id: fd.get("assessment_id"), return_to: fd.get("return_to") ?? undefined });
  if (!parsed.success) return refuse("Something was wrong with that request. Reload and try again.");

  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return refuse(UPLOAD_ERROR_MESSAGES.empty);
  const max = maxFileBytes(process.env.MAX_FILE_SIZE_MB);
  if (file.size > max) return refuse(`${UPLOAD_ERROR_MESSAGES.too_large} The limit is ${Math.floor(max / 1024 / 1024)} MB.`);

  const result = await submitWork({
    student_ref_id: student.id,
    assessment_id: parsed.data.assessment_id,
    file: { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
    max_bytes: max,
  });

  if (!result.ok) {
    if (result.reason === "invalid_file") return refuse(UPLOAD_ERROR_MESSAGES[result.file]);
    return refuse(MESSAGES[result.reason]);
  }
  revalidatePath(PATH);
  const params = parseReturnTo(parsed.data.return_to, PATH) ?? {};
  redirect(buildHref(PATH, params, { drawer: undefined, id: undefined, notice: result.replaced ? "replaced" : "uploaded" }));
}
