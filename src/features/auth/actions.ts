"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIpFromHeaders } from "@/shared/lib/rate-limit";
import { createSession, destroySession } from "@/shared/lib/session";
import {
  EMAIL_TAKEN_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  NOT_APPROVED_MESSAGE,
  PENDING_MESSAGE,
  homePathFor,
  retryMinutes,
} from "./domain";
import { fieldErrors, loginSchema, registerSchema } from "./schema";
import { attemptLogin, registerStudent } from "./service";

export interface FormState {
  error?: string;
  /** Per-field messages keyed by snake_case field name. */
  fields?: Record<string, string>;
  /** Echo of non-secret values so the form keeps what the user typed. */
  values?: Record<string, string>;
}

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

const tooMany = (seconds?: number) =>
  `Too many attempts. Try again in ${retryMinutes(seconds ?? 0)} minute(s).`;

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    identifier: text(formData, "identifier"),
    password: text(formData, "password"),
  });
  const values = { identifier: text(formData, "identifier").slice(0, 254) };
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values };

  const ip = clientIpFromHeaders(await headers());
  const result = await attemptLogin({ ...parsed.data, ip });

  if (!result.ok) {
    switch (result.reason) {
      case "rate_limited":
        return { error: tooMany(result.retry_after_seconds), values };
      case "pending":
        return { error: PENDING_MESSAGE, values };
      case "rejected":
        return { error: NOT_APPROVED_MESSAGE, values };
      default:
        return { error: INVALID_CREDENTIALS_MESSAGE, values };
    }
  }

  await createSession({ user_id: result.user_id, role: result.role });
  redirect(homePathFor(result.role));
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = {
    full_name: text(formData, "full_name"),
    email: text(formData, "email"),
    date_of_birth: text(formData, "date_of_birth"),
    academic_year: text(formData, "academic_year"),
    programme_id: text(formData, "programme_id"),
    password: text(formData, "password"),
    confirm_password: text(formData, "confirm_password"),
  };
  // Echo back everything except the passwords.
  const values = {
    full_name: raw.full_name,
    email: raw.email,
    date_of_birth: raw.date_of_birth,
    academic_year: raw.academic_year,
    programme_id: raw.programme_id,
  };

  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values };

  const ip = clientIpFromHeaders(await headers());
  const result = await registerStudent(parsed.data, ip);

  if (!result.ok) {
    switch (result.reason) {
      case "rate_limited":
        return { error: tooMany(result.retry_after_seconds), values };
      case "rejected":
        return { error: NOT_APPROVED_MESSAGE, values };
      case "email_taken":
        return { fields: { email: EMAIL_TAKEN_MESSAGE }, values };
      case "invalid_programme":
        return { fields: { programme_id: "Select a valid programme." }, values };
      case "invalid_year":
        return { fields: { academic_year: "Select a valid academic year." }, values };
    }
  }

  redirect("/login?registered=1");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}
