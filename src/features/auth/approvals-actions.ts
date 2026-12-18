"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/shared/lib/session";
import { buildHref, parseReturnTo } from "@/shared/lib/url";
import { approveRegistration, rejectRegistration } from "./approvals-service";
import { decisionSchema } from "./schema";

const PATH = "/staff/approvals";

function field(formData: FormData, key: string): string | undefined {
  const v = formData.get(key);
  return typeof v === "string" ? v : undefined;
}

/**
 * Sends the staff member back to the list they came from (same filters and page), with the
 * drawer closed and a one-time notice. `return_to` is validated, so it can never redirect
 * off-site (open redirect).
 */
function backToQueue(returnTo: string, notice: Record<string, string>): never {
  const current = parseReturnTo(returnTo, PATH) ?? {};
  redirect(buildHref(PATH, current, { drawer: undefined, id: undefined, notice: undefined, sid: undefined, ...notice }));
}

export async function approveApplicationAction(formData: FormData): Promise<void> {
  // Defence in depth: every action re-checks the session and role itself.
  const staff = await requireStaff();
  const parsed = decisionSchema.safeParse({
    user_id: field(formData, "user_id"),
    return_to: field(formData, "return_to") ?? PATH,
  });
  if (!parsed.success) redirect(PATH);

  const result = await approveRegistration({ user_id: parsed.data.user_id, actor_id: staff.id });
  revalidatePath(PATH);
  backToQueue(
    parsed.data.return_to,
    result.ok ? { notice: "approved", sid: result.student_id } : { notice: "already_processed" },
  );
}

export async function rejectApplicationAction(formData: FormData): Promise<void> {
  const staff = await requireStaff();
  const parsed = decisionSchema.safeParse({
    user_id: field(formData, "user_id"),
    return_to: field(formData, "return_to") ?? PATH,
    reason: field(formData, "reason"),
  });
  if (!parsed.success) redirect(PATH);

  const result = await rejectRegistration({
    user_id: parsed.data.user_id,
    actor_id: staff.id,
    reason: parsed.data.reason,
  });
  revalidatePath(PATH);
  backToQueue(parsed.data.return_to, { notice: result.ok ? "rejected" : "already_processed" });
}
