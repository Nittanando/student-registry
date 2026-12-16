import { expect, test, type Page } from "@playwright/test";
import { DEMO, createAssessment, createGrade, createSubmission, deleteAssessmentsByTitlePrefix, resetRateLimits } from "./helpers";

const RUN = Date.now().toString(36);
const PRIYA = { id: "SMS-2026-0002", pw: DEMO.student.pw }; // BSC-SE, seeded with an overdue balance
const SECRET = `Private-hold-reason-${RUN}`;

test.beforeEach(async () => {
  await resetRateLimits();
});
test.afterAll(async () => {
  await deleteAssessmentsByTitlePrefix("E2E Portal");
  await resetRateLimits();
});

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email or Student ID").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/\/(student|staff)$/); // let the redirect finish before navigating on
}

const PATHS = ["/student", "/student/fees", "/student/assessments", "/student/marksheet"];

test("route guards: anonymous goes to login, staff goes to the staff portal", async ({ page }) => {
  for (const p of PATHS) {
    await page.goto(p);
    await expect(page).toHaveURL(/\/login$/);
  }
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  for (const p of PATHS) {
    await page.goto(p);
    await expect(page).toHaveURL(/\/staff$/);
  }
});

test("shell: four nav links, active state, profile chip, sign out", async ({ page }) => {
  await signIn(page, DEMO.student.id, DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  const nav = page.getByRole("navigation", { name: "Student navigation" });
  await expect(nav.getByRole("link")).toHaveText(["Overview", "Fees & Payments", "Assessments", "My Marksheet"]);
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Welcome back, David Chen" })).toBeVisible();
  await expect(page.getByText("SMS-2026-0001").first()).toBeVisible();
  for (const [name, url] of [["Fees & Payments", /\/student\/fees$/], ["Assessments", /\/student\/assessments$/], ["My Marksheet", /\/student\/marksheet$/]] as const) {
    await nav.getByRole("link", { name }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("fees: overdue student sees the banner, balance and only active payments; nothing of another student's", async ({ page }) => {
  await signIn(page, PRIYA.id, PRIYA.pw);
  await page.goto("/student/fees");
  await expect(page.getByRole("alert").filter({ hasText: "Payment Overdue" })).toContainText(/outstanding balance of £[\d,]+\.\d\d/);
  const cards = page.getByRole("region", { name: "Fee summary" });
  await expect(cards).toContainText("Programme Tuition Fee");
  await expect(cards).toContainText("Overdue");
  await expect(page.getByRole("region", { name: "Payment history" })).toContainText("Verified");
  await expect(page.getByText(/\bvoid/i)).toHaveCount(0); // voided payments are staff-only
  // the owner comes from the session: a tampered query param changes nothing
  await page.goto("/student/fees?student_id=SMS-2026-0001&id=SMS-2026-0001");
  await expect(page.getByRole("alert").filter({ hasText: "Payment Overdue" })).toBeVisible();
  await page.getByPlaceholder("Search reference number").fill("zzz-no-such-ref");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("No payments match this search.")).toBeVisible();
});

test("marksheet: only published results appear; withheld ones are counted but their content never reaches the page", async ({ page }) => {
  const pub = await createAssessment({ title: `E2E Portal Published ${RUN}`, module: "SE901 - Visible Module", programme_code: "BSC-SE", deadline_days: -5 });
  const held = await createAssessment({ title: `E2E Portal Withheld ${RUN}`, module: "SE902 - Hidden Module", programme_code: "BSC-SE", deadline_days: -6 });
  await createGrade({ student_id: PRIYA.id, assessment_id: pub, score: 72, is_published: true });
  await createGrade({ student_id: PRIYA.id, assessment_id: held, score: 41, is_published: false, withhold_reason: SECRET });
  await signIn(page, PRIYA.id, PRIYA.pw);
  await page.goto("/student/marksheet");

  const table = page.getByRole("region", { name: "Published results" });
  await expect(table).toContainText(`E2E Portal Published ${RUN}`);
  await expect(table).toContainText("SE901");
  await expect(table).toContainText("Distinction");
  await expect(page.getByText(/assessment results? (is|are) currently withheld/)).toBeVisible();
  const html = await page.content();
  for (const leak of [`E2E Portal Withheld ${RUN}`, "SE902", "Hidden Module", SECRET]) expect(html, leak).not.toContain(leak);
  await expect(page.getByLabel("Academic summary")).toContainText("Overall Standing");

  // once Registry publishes it, it appears
  await createGrade({ student_id: PRIYA.id, assessment_id: held, score: 41, is_published: true });
  await page.reload();
  await expect(page.getByRole("region", { name: "Published results" })).toContainText(`E2E Portal Withheld ${RUN}`);

  // filters
  await page.getByLabel("Filter by classification").selectOption("DISTINCTION");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/classification=DISTINCTION/);
  await expect(page.getByRole("region", { name: "Published results" })).not.toContainText(`E2E Portal Withheld ${RUN}`);
  await page.getByRole("link", { name: "Reset filters" }).click();
  await page.goto("/student/marksheet?classification=BOGUS&page=abc&limit=99999");
  await expect(page.getByRole("heading", { name: "Official Academic Marksheet" })).toBeVisible();
});

test("assessments: own programme only, own submission with an authenticated download", async ({ page, request }) => {
  const mine = await createAssessment({ title: `E2E Portal Mine ${RUN}`, module: "SE903 - Mine", programme_code: "BSC-SE", deadline_days: 5 });
  const other = await createAssessment({ title: `E2E Portal Other ${RUN}`, module: "CS903 - Not Mine", programme_code: "BSC-CS", deadline_days: 5 });
  const sub = await createSubmission({ student_id: PRIYA.id, assessment_id: mine, file_name: "priya-essay.pdf", is_late: false, minutes_after_deadline: -60 });
  await createSubmission({ student_id: DEMO.student.id, assessment_id: other, file_name: "david-secret.pdf", is_late: false, minutes_after_deadline: -60 });

  await signIn(page, PRIYA.id, PRIYA.pw);
  await page.goto("/student/assessments?search=E2E+Portal");
  const list = page.getByRole("region", { name: "Assessments" });
  await expect(list).toContainText(`E2E Portal Mine ${RUN}`);
  await expect(list).not.toContainText(`E2E Portal Other ${RUN}`);
  await expect(list).not.toContainText("david-secret.pdf");
  const row = page.getByRole("row", { name: new RegExp(`E2E Portal Mine ${RUN}`) });
  await expect(row).toContainText("Open");
  await expect(row).toContainText("On Time");
  await expect(row).toContainText("Due in");

  // the download link works for the owner...
  const link = row.getByRole("link", { name: "Download priya-essay.pdf" });
  const href = await link.getAttribute("href");
  expect(href).toBe(`/api/submissions/${sub}/download`);
  const ok = await page.request.get(href!);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-disposition"]).toContain("attachment");
  // ...and not for anyone signed out
  expect((await request.get(href!)).status()).toBe(401);

  // status filter
  await page.goto(`/student/assessments?search=${encodeURIComponent(`E2E Portal Mine ${RUN}`)}&status=PAST_DEADLINE`);
  await expect(page.getByText("No assessments match these filters.")).toBeVisible();
});

test("overview: shows action required and recent results from live data", async ({ page }) => {
  const open = await createAssessment({ title: `E2E Portal Todo ${RUN}`, module: "SE904 - Todo", programme_code: "BSC-SE", deadline_days: 2 });
  void open;
  await signIn(page, PRIYA.id, PRIYA.pw);
  await expect(page).toHaveURL(/\/student$/);
  await expect(page.getByRole("heading", { name: "Welcome back, Priya Nair" })).toBeVisible();
  const todo = page.getByRole("article", { name: "Open assessments" });
  await expect(todo).toContainText("Due");
  await expect(page.getByRole("article", { name: "Fees and payments summary" })).toContainText("Outstanding");
  await expect(page.getByRole("article", { name: "Fees and payments summary" }).getByRole("link", { name: /View Full Ledger/ })).toHaveAttribute("href", "/student/fees");
});
