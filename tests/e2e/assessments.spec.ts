import { expect, test, type Page } from "@playwright/test";
import { DEMO, createAssessment, createSubmission, deleteAssessmentsByTitlePrefix, resetRateLimits } from "./helpers";

const RUN = Date.now().toString(36);
const TITLE = `E2E Coursework ${RUN}`;
const notice = (page: Page, text: string | RegExp) => page.locator('main [role="status"], main [role="alert"]').filter({ hasText: text });

test.beforeEach(async () => {
  await resetRateLimits();
});
test.afterAll(async () => {
  await deleteAssessmentsByTitlePrefix(`E2E `);
  await resetRateLimits();
});

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email or Student ID").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}
async function staff(page: Page, path = "/staff/assessments") {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await page.goto(path);
}

test("route guards", async ({ page }) => {
  await page.goto("/staff/assessments");
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, DEMO.student.id, DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/staff/assessments");
  await expect(page).toHaveURL(/\/student$/);
});

test("create: validation keeps choices, success lists it, filters work", async ({ page }) => {
  await staff(page, `/staff/assessments?search=${encodeURIComponent("E2E ")}`);
  await page.getByRole("link", { name: "Create Assessment" }).click();
  const d = page.getByRole("dialog", { name: "Create Assessment" });
  await d.getByRole("button", { name: "Create Assessment" }).click();
  await expect(d.getByText(/Enter a title/)).toBeVisible();
  await expect(d.getByText(/Enter the module/)).toBeVisible();
  await expect(d.getByText("Select a programme.")).toBeVisible();
  await expect(d.getByText("Enter a valid deadline.")).toBeVisible();

  await d.getByLabel("Assessment Title").fill(TITLE);
  await d.getByLabel("Programme").selectOption({ label: "BSC-CS — BSc Computer Science" });
  await d.getByRole("button", { name: "Create Assessment" }).click();
  await expect(d.getByText(/Enter the module/)).toBeVisible();
  await expect(d.getByLabel("Programme")).toHaveValue(/.+/); // the chosen programme survived the error
  await expect(d.getByLabel("Assessment Title")).toHaveValue(TITLE);

  await d.getByLabel("Module").fill("CS101 - E2E Systems");
  await d.getByLabel(/Submission Deadline/).fill("2031-12-20T23:59");
  await d.getByRole("button", { name: "Create Assessment" }).click();
  await expect(page).toHaveURL(/notice=created/);
  await expect(notice(page, "Assessment created.")).toBeVisible();
  const view = page.getByRole("dialog", { name: `Submissions — ${TITLE}` });
  await expect(view).toBeVisible();
  await expect(view).toContainText("20 Dec 2031, 23:59");
  await expect(view.getByText("No submissions yet.")).toBeVisible();

  await page.goto(`/staff/assessments?search=${encodeURIComponent(TITLE)}`);
  const row = page.getByRole("row", { name: new RegExp(TITLE) });
  await expect(row).toContainText("CS101");
  await expect(row).toContainText("BSC-CS");
  await expect(row).toContainText("0 Late");

  await page.getByLabel("Filter by assessment status").selectOption("PAST_DEADLINE");
  await expect(page.getByText("No assessments match these filters.")).toBeVisible();
  await page.getByLabel("Filter by assessment status").selectOption("OPEN");
  await expect(page.getByRole("row", { name: new RegExp(TITLE) })).toBeVisible();
  await page.goto("/staff/assessments?page=abc&limit=9999&status=BOGUS");
  await expect(page.getByRole("heading", { name: "Assessments & Submissions" })).toBeVisible(); // garbage falls back
});

test("submissions inspector: late flag, filters, search, missing, download", async ({ page }) => {
  const id = await createAssessment({ title: `E2E Inspect ${RUN}`, module: "CS201 - Inspect", deadline_days: -1 });
  await createSubmission({ student_id: "SMS-2026-0001", assessment_id: id, file_name: "david_cw1.pdf", is_late: true, minutes_after_deadline: 556, content: "david-secret-content" });

  await staff(page, `/staff/assessments?search=${encodeURIComponent(`E2E Inspect ${RUN}`)}`);
  const row = page.getByRole("row", { name: new RegExp(`E2E Inspect ${RUN}`) });
  await expect(row).toContainText("1 Late");
  await expect(row).toContainText("closed");
  await row.getByRole("link").click();

  const d = page.getByRole("dialog", { name: `Submissions — E2E Inspect ${RUN}` });
  await expect(d).toContainText("1 submitted (1 Late)");
  const list = d.getByRole("list", { name: "Submissions" });
  await expect(list).toContainText("David Chen");
  await expect(list).toContainText("LATE · 9h 16m");
  await expect(list).toContainText("david_cw1.pdf");

  await d.getByRole("link", { name: /On Time/ }).click();
  await expect(d.getByText("No submissions yet.")).toBeVisible();
  await d.getByRole("link", { name: /Late Only/ }).click();
  await expect(d.getByRole("list", { name: "Submissions" })).toContainText("David Chen");
  await d.getByRole("link", { name: /Missing/ }).click();
  await expect(d.getByRole("list", { name: "Submissions" }).getByText("David Chen")).toHaveCount(0);
  await d.getByRole("link", { name: /^All/ }).click();
  await d.getByLabel("Search student name or Student ID").fill("nobody-here");
  await d.getByLabel("Search student name or Student ID").press("Enter");
  await expect(d.getByText("No students match this search.")).toBeVisible();

  await page.goto(`/staff/assessments?search=${encodeURIComponent(`E2E Inspect ${RUN}`)}&drawer=view&id=${id}`);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download david_cw1.pdf" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("david_cw1.pdf");
});

test("edit: programme locks once work is submitted; other fields still save", async ({ page }) => {
  const id = await createAssessment({ title: `E2E Locked ${RUN}`, module: "CS301 - Lock", deadline_days: 5 });
  await createSubmission({ student_id: "SMS-2026-0001", assessment_id: id, file_name: "x.pdf" });
  await staff(page, `/staff/assessments?drawer=edit&id=${id}`);
  const d = page.getByRole("dialog", { name: "Edit Assessment" });
  await expect(d.getByLabel("Programme")).toBeDisabled();
  await expect(d.getByText(/Locked: students have already submitted/)).toBeVisible();
  await d.getByLabel("Assessment Title").fill(`E2E Locked Renamed ${RUN}`);
  await d.getByRole("button", { name: "Save changes" }).click();
  await expect(notice(page, "Assessment updated.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: `Submissions — E2E Locked Renamed ${RUN}` })).toBeVisible();

  // a tampered form cannot move it to another programme either
  await page.goto(`/staff/assessments?drawer=edit&id=${id}`);
  // use a REAL, valid programme (MSC-DS) so the only thing that can stop this is the lock itself
  await page.goto(`/staff/approvals`); // any page to read programme ids from a select
  const otherId = await page.getByLabel("Filter by programme").locator("option", { hasText: "MSC-DS" }).getAttribute("value");
  expect(otherId).toBeTruthy();
  await page.goto(`/staff/assessments?drawer=edit&id=${id}`);
  await page.locator('input[type="hidden"][name="programme_id"]').evaluate((el: HTMLInputElement, v: string) => {
    el.value = v;
  }, otherId!);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("The programme cannot be changed once students have submitted work.")).toBeVisible();
});

test("download route: who may read a submitted file", async ({ page, browser }) => {
  const id = await createAssessment({ title: `E2E Download ${RUN}`, module: "CS401 - DL", deadline_days: 3 });
  const subId = await createSubmission({ student_id: "SMS-2026-0001", assessment_id: id, file_name: "My Report.pdf", content: "david-private-text" });
  const url = `/api/submissions/${subId}/download`;

  // anonymous: 401, and the content is never leaked
  const anon = await (await browser.newContext()).request.get(url);
  expect(anon.status()).toBe(401);
  expect(await anon.text()).not.toContain("david-private-text");

  // staff: 200 as an attachment with safe headers
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  const ok = await page.request.get(url);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-type"]).toBe("application/pdf");
  expect(ok.headers()["content-disposition"]).toMatch(/^attachment; filename="My Report\.pdf"/);
  expect(ok.headers()["x-content-type-options"]).toBe("nosniff");
  expect(ok.headers()["cache-control"]).toContain("no-store");
  expect(await ok.text()).toContain("david-private-text");

  // junk ids, ids that are not UUIDs and unknown UUIDs: the same 404
  for (const bad of ["not-a-uuid", "..%2F..%2Fetc%2Fpasswd", "00000000-0000-0000-0000-000000000000"]) {
    expect((await page.request.get(`/api/submissions/${bad}/download`)).status(), bad).toBe(404);
  }

  // the owning student: 200
  const owner = await browser.newContext();
  const op = await owner.newPage();
  await signIn(op, DEMO.student.id, DEMO.student.pw);
  await expect(op).toHaveURL(/\/student$/);
  expect((await owner.request.get(url)).status()).toBe(200);
  await owner.close();

  // a different student: 404 (indistinguishable from "does not exist")
  await resetRateLimits();
  const other = await browser.newContext();
  const pp = await other.newPage();
  await signIn(pp, "SMS-2026-0002", "StudentPortal!2026");
  await expect(pp).toHaveURL(/\/student$/);
  const denied = await other.request.get(url);
  expect(denied.status()).toBe(404);
  expect(await denied.text()).not.toContain("david-private-text");
  await other.close();
});
