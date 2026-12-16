"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors } from "@/features/auth/schema";
import { requireStaff } from "@/shared/lib/session";
import { buildHref, parseReturnTo } from "@/shared/lib/url";
import { createStudentSchema, statusChangeSchema, updateStudentSchema } from "./schema";
import { enrolStudent, setEnrolmentStatus, updateStudentRecord } from "./service";

const PATH = "/staff/students";

export interface StudentFormState {
  error?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
}

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

export async function createStudentAction(_prev: StudentFormState, fd: FormData): Promise<StudentFormState> {
  const actor = await requireStaff();
  const raw = {
    full_name: text(fd, "full_name"),
    email: text(fd, "email"),
    date_of_birth: text(fd, "date_of_birth"),
    academic_year: text(fd, "academic_year"),
    programme_id: text(fd, "programme_id"),
    password: text(fd, "password"),
  };
  const { password: _password, ...values } = raw; // never echo the password back
  void _password;

  const parsed = createStudentSchema.safeParse(raw);
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values };

  const result = await enrolStudent({ ...parsed.data, actor_id: actor.id });
  if (!result.ok) {
    return result.reason === "email_taken"
      ? { fields: { email: "A user with this email already exists." }, values }
      : { fields: { programme_id: "Select a valid programme." }, values };
  }
  revalidatePath(PATH);
  revalidatePath("/staff/approvals");
  redirect(buildHref(PATH, {}, { notice: "created", sid: result.student_id, drawer: "view", id: result.student_ref_id }));
}

export async function updateStudentAction(_prev: StudentFormState, fd: FormData): Promise<StudentFormState> {
  const actor = await requireStaff();
  const raw = {
    id: text(fd, "id"),
    full_name: text(fd, "full_name"),
    email: text(fd, "email"),
    date_of_birth: text(fd, "date_of_birth"),
  };
  const params = parseReturnTo(text(fd, "return_to"), PATH) ?? {};
  const parsed = updateStudentSchema.safeParse(raw);
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values: raw };

  const result = await updateStudentRecord({ ...parsed.data, actor_id: actor.id });
  if (!result.ok) {
    return result.reason === "email_taken"
      ? { fields: { email: "A user with this email already exists." }, values: raw }
      : { error: "This student record no longer exists.", values: raw };
  }
  revalidatePath(PATH);
  redirect(buildHref(PATH, params, { drawer: "view", id: parsed.data.id, notice: "updated", sid: undefined }));
}

export async function changeStatusAction(fd: FormData): Promise<void> {
  const actor = await requireStaff();
  const parsed = statusChangeSchema.safeParse({
    id: text(fd, "id"),
    enrolment_status: text(fd, "enrolment_status"),
    return_to: text(fd, "return_to"),
  });
  const params = parseReturnTo(text(fd, "return_to"), PATH) ?? {};
  const gone = { notice: "not_found", drawer: undefined, id: undefined, sid: undefined };
  if (!parsed.success) redirect(buildHref(PATH, params, gone));

  const r = await setEnrolmentStatus({ ...parsed.data, actor_id: actor.id });
  revalidatePath(PATH);
  redirect(buildHref(PATH, params, r.ok ? { notice: "status_updated", sid: undefined } : gone));
}
