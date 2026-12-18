"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors } from "@/features/auth/schema";
import { requireStaff } from "@/shared/lib/session";
import { buildHref } from "@/shared/lib/url";
import { assessmentFormSchema, updateAssessmentSchema } from "./schema";
import { createAssessment, updateAssessment } from "./service";

const PATH = "/staff/assessments";

export interface AssessmentFormState {
  error?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
}

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

const readValues = (fd: FormData) => ({
  title: text(fd, "title"),
  module: text(fd, "module"),
  programme_id: text(fd, "programme_id"),
  deadline: text(fd, "deadline"),
});

export async function createAssessmentAction(_prev: AssessmentFormState, fd: FormData): Promise<AssessmentFormState> {
  const actor = await requireStaff();
  const values = readValues(fd);
  const parsed = assessmentFormSchema.safeParse(values);
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values };

  const r = await createAssessment({ ...parsed.data, actor_id: actor.id });
  if (!r.ok) return { fields: { programme_id: "Select a valid programme." }, values };
  revalidatePath(PATH);
  revalidatePath("/staff");
  redirect(buildHref(PATH, {}, { drawer: "view", id: r.id, notice: "created" }));
}

export async function updateAssessmentAction(_prev: AssessmentFormState, fd: FormData): Promise<AssessmentFormState> {
  const actor = await requireStaff();
  const values = { ...readValues(fd), id: text(fd, "id") };
  const parsed = updateAssessmentSchema.safeParse(values);
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values };

  const r = await updateAssessment({ ...parsed.data, actor_id: actor.id });
  if (!r.ok) {
    switch (r.reason) {
      case "programme_locked":
        return { fields: { programme_id: "The programme cannot be changed once students have submitted work." }, values };
      case "invalid_programme":
        return { fields: { programme_id: "Select a valid programme." }, values };
      default:
        return { error: "This assessment no longer exists.", values };
    }
  }
  revalidatePath(PATH);
  revalidatePath("/staff");
  redirect(buildHref(PATH, {}, { drawer: "view", id: r.id, notice: "updated" }));
}
