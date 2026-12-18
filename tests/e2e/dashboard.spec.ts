import { expect, test, type Page } from "@playwright/test";
import { DEMO, createApplicant, createAssessment, deleteAssessmentsByTitlePrefix, deleteUsersByEmailPrefix, resetRateLimits } from "./helpers";

const RUN = Date.now().toString(36);
const PREFIX = `e2e-dash-${RUN}-`;
const TITLE = `Dash Coursework ${RUN}`;

test.beforeEach(async () => {
  await resetRateLimits();
});
test.afterAll(async () => {
  await deleteUsersByEmailPrefix(PREFIX);
  await deleteAssessmentsByTitlePrefix(TITLE);
  await resetRateLimits();
});

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email or Student ID").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}

test("route guards", async ({ page }) => {
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, DEMO.student.id, DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/student$/);
});

test("staff land on the dashboard with metrics, triage, queue and assessments", async ({ page }) => {
  await createApplicant({ email: `${PREFIX}queue@example.com`, full_name: `Queue Person ${RUN}`, age_seconds: 3 * 3600 });
  await createAssessment({ title: TITLE, module: "CS101", deadline_days: 3 });

  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await expect(page.getByRole("heading", { name: "Registry Dashboard" })).toBeVisible();

  const kpis = page.getByRole("region", { name: "Key registry metrics" });
  for (const label of ["Total Enrolled", "Pending Approvals", "Overdue Fee Balance", "Active Assessments"]) {
    await expect(kpis.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(kpis).toContainText("Action required"); // there is a pending applicant
  await expect(kpis).toContainText(/\d+ students? overdue/);

  // overdue triage: the seeded overdue student is listed with days late and the balance
  const triage = page.getByRole("article").filter({ hasText: "Overdue Fee Accounts" });
  const priya = triage.getByRole("row", { name: /SMS-2026-0002/ });
  await expect(priya).toContainText("£4,500.00");
  await expect(priya).toContainText(/\d+d late/);
  await expect(triage.getByRole("row", { name: /SMS-2026-0001/ })).toHaveCount(0); // fully paid

  // pending queue shows the applicant with a relative age
  const queue = page.getByRole("article").filter({ hasText: "Pending Self-Registrations" });
  await expect(queue.getByText(`Queue Person ${RUN}`)).toBeVisible();
  await expect(queue.getByText(/3h ago/)).toBeVisible();

  // assessments card
  const assessments = page.getByRole("region", { name: "Recent and upcoming assessments" });
  const row = assessments.getByRole("listitem").filter({ hasText: TITLE });
  await expect(row).toContainText("CS101");
  await expect(row).toContainText(/0\/\d+ submitted/);
  await expect(row).toContainText("On track");
});

test("dashboard actions deep-link into the right drawers", async ({ page }) => {
  await createApplicant({ email: `${PREFIX}link@example.com`, full_name: `Link Person ${RUN}`, age_seconds: 5000 });
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);

  await page.getByRole("link", { name: "Record payment for Priya Nair" }).click();
  await expect(page).toHaveURL(/\/staff\/fees\?drawer=pay&id=/);
  await expect(page.getByRole("dialog", { name: "Record Fee Payment" })).toContainText("Priya Nair");

  await page.goto("/staff");
  await page.getByRole("link", { name: "View all" }).first().click();
  await expect(page).toHaveURL(/\/staff\/fees\?payment_status=OVERDUE/);
  await expect(page.getByRole("row", { name: /SMS-2026-0001/ })).toHaveCount(0);

  await page.goto("/staff");
  const queue = page.getByRole("article").filter({ hasText: "Pending Self-Registrations" });
  await queue.getByRole("link", { name: `Review Link Person ${RUN}` }).click();
  await expect(page).toHaveURL(/\/staff\/approvals\?drawer=view&id=/);
  await expect(page.getByRole("dialog", { name: "Review Student Registration" })).toContainText(`Link Person ${RUN}`);
});

test("approving from the dashboard flow updates the metrics", async ({ page }) => {
  await createApplicant({ email: `${PREFIX}count@example.com`, full_name: `Count Person ${RUN}`, age_seconds: 4000 });
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  const read = async () => {
    const txt = await page.getByRole("region", { name: "Key registry metrics" }).getByRole("article").filter({ hasText: "Pending Approvals" }).innerText();
    return Number(txt.match(/\n(\d+)\n/)?.[1] ?? NaN);
  };
  const before = await read();
  expect(before).toBeGreaterThan(0);
  await page.goto(`/staff/approvals?search=${encodeURIComponent(`${PREFIX}count`)}`);
  await page.getByRole("link", { name: `Review Count Person ${RUN}` }).click();
  await page.getByRole("button", { name: "Approve & Enrol Student" }).click();
  await expect(page).toHaveURL(/notice=approved/);
  await page.goto("/staff");
  expect(await read()).toBe(before - 1);
});
