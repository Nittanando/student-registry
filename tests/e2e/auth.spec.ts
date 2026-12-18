import { expect, test, type Page } from "@playwright/test";
import { DEMO, deleteUsersByEmailPrefix, resetRateLimits } from "./helpers";

const NOT_APPROVED = "Your registration was not approved. Please contact the Registry Office.";
const PREFIX = `e2e-${Date.now().toString(36)}-`;

test.beforeEach(async () => {
  await resetRateLimits();
});
test.afterAll(async () => {
  await deleteUsersByEmailPrefix(PREFIX);
  await resetRateLimits();
});

/** Our alerts only: Next.js adds its own role="alert" route announcer outside <main>. */
const alert = (page: Page) => page.locator('main [role="alert"]');

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email or Student ID").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}

test("anonymous visitors are sent to /login from / and from protected pages", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/student");
  await expect(page).toHaveURL(/\/login$/);
});

test("staff sign in lands on the staff dashboard and can sign out", async ({ page }) => {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await expect(page.getByRole("heading", { name: "Registry Dashboard" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/login$/);
});

test("student signs in with a Student ID and is kept out of the staff area", async ({ page }) => {
  await signIn(page, DEMO.student.id.toLowerCase(), DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  await expect(page.getByRole("heading", { name: "Welcome back, David Chen" })).toBeVisible();
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/student$/);
});

test("a signed-in user visiting /login is redirected home", async ({ page }) => {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/staff$/);
});

test("session cookie is HttpOnly and SameSite=Lax", async ({ page, context }) => {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  const cookie = (await context.cookies()).find((c) => c.name === "sms_session");
  expect(cookie).toBeDefined();
  expect(cookie!.httpOnly).toBe(true);
  expect(cookie!.sameSite).toBe("Lax");
  expect(await page.evaluate(() => document.cookie)).not.toContain("sms_session");
});

test("wrong credentials show one generic message", async ({ page }) => {
  await signIn(page, DEMO.staff.id, "WrongPassword1");
  await expect(alert(page)).toHaveText("Invalid email, Student ID or password.");
  await signIn(page, "nobody@example.com", "WrongPassword1");
  await expect(alert(page)).toHaveText("Invalid email, Student ID or password.");
});

test("pending and rejected accounts see their messages only with the right password", async ({ page }) => {
  await signIn(page, DEMO.pending.id, "WrongPassword1");
  await expect(alert(page)).toHaveText("Invalid email, Student ID or password.");
  await signIn(page, DEMO.pending.id, DEMO.pending.pw);
  await expect(alert(page)).toContainText("pending Registry Staff approval");
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page, DEMO.rejected.id, DEMO.rejected.pw);
  await expect(alert(page)).toHaveText(NOT_APPROVED);
});

test("11th failed attempt is rate limited", async ({ page }) => {
  for (let i = 0; i < 10; i++) await signIn(page, DEMO.staff.id, "WrongPassword1");
  await signIn(page, DEMO.staff.id, DEMO.staff.pw); // correct password, still blocked
  await expect(alert(page)).toContainText("Too many attempts");
});

test("demo accounts prefill the form when DEMO_MODE is on", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Registry Staff \(Admin\)/ }).click();
  await expect(page.getByLabel("Email or Student ID")).toHaveValue("staff@registry.edu");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(/\/staff$/);
});

test("self-registration creates a pending account that cannot sign in yet", async ({ page }) => {
  const email = `${PREFIX}new@example.com`;
  await page.goto("/register");
  await page.getByLabel("Full Name").fill("E2E Student");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Date of Birth").fill("2003-08-14");
  await page.getByLabel("Programme").selectOption({ index: 1 });
  await page.getByLabel("Password", { exact: true }).fill("Sup3rSecret!!");
  await page.getByLabel("Confirm Password", { exact: true }).fill("Sup3rSecret!!");
  await page.getByRole("button", { name: "Submit Registration" }).click();

  await expect(page).toHaveURL(/\/login\?registered=1$/);
  await expect(page.getByRole("status")).toContainText("Registration submitted");

  await signIn(page, email, "Sup3rSecret!!");
  await expect(alert(page)).toContainText("pending Registry Staff approval");
});

test("registration validates input and keeps non-secret values", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Full Name").fill("X");
  await page.getByLabel("Email Address").fill("not-an-email");
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByLabel("Confirm Password", { exact: true }).fill("different");
  await page.getByRole("button", { name: "Submit Registration" }).click();
  await expect(page.getByText("Enter your full name.")).toBeVisible();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Select a programme.")).toBeVisible();
  await expect(page.getByLabel("Email Address")).toHaveValue("not-an-email");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
});

test("registering with a rejected email shows the not-approved message", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Full Name").fill("Omar Haddad");
  await page.getByLabel("Email Address").fill(DEMO.rejected.id);
  await page.getByLabel("Date of Birth").fill("2001-02-09");
  await page.getByLabel("Programme").selectOption({ index: 1 });
  await page.getByLabel("Password", { exact: true }).fill("Sup3rSecret!!");
  await page.getByLabel("Confirm Password", { exact: true }).fill("Sup3rSecret!!");
  await page.getByRole("button", { name: "Submit Registration" }).click();
  await expect(alert(page)).toHaveText(NOT_APPROVED);
});

test("register: a validation error keeps the chosen programme and year", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Full Name").fill("Keep Choices");
  await page.getByLabel("Email Address").fill("keep-choices@example.com");
  await page.getByLabel("Date of Birth").fill("2004-06-15");
  await page.getByLabel("Programme").selectOption({ index: 2 });
  const chosen = await page.getByLabel("Programme").inputValue();
  expect(chosen).not.toBe("");
  await page.getByLabel("Password", { exact: true }).fill("Registered#2026");
  await page.getByLabel("Confirm Password", { exact: true }).fill("Different#2026");
  await page.getByRole("button", { name: "Submit Registration" }).click();
  await expect(page.getByText("Passwords do not match.")).toBeVisible();
  await expect(page.getByLabel("Programme")).toHaveValue(chosen);
  await expect(page.getByLabel("Full Name")).toHaveValue("Keep Choices");
});
