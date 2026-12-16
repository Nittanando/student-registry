import { expect, test, type Page } from "@playwright/test";
import { DEMO, createActiveStudent, createAssessment, createSubmission, deleteAssessmentsByTitlePrefix, deleteUsersByEmailPrefix, resetRateLimits } from "./helpers";

const RUN = Date.now().toString(36);
const PREFIX = `e2e-mark-${RUN}-`;
const SE = `E2E Marks SE ${RUN}`; // BSC-SE: Priya (seeded, fee hold of £4,500)
const CS = `E2E Marks CS ${RUN}`; // BSC-CS: David (seeded, fully paid) + two extra students
const notice = (page: Page, text: string | RegExp) => page.locator('main [role="status"], main [role="alert"]').filter({ hasText: text });

test.beforeEach(async () => {
  await resetRateLimits();
});
test.afterAll(async () => {
  await deleteAssessmentsByTitlePrefix("E2E Marks");
  await deleteUsersByEmailPrefix(PREFIX);
  await resetRateLimits();
});

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email or Student ID").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}
async function staff(page: Page, path: string) {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await page.goto(path);
}

test("route guards", async ({ page }) => {
  await page.goto("/staff/marksheet");
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, DEMO.student.id, DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/staff/marksheet");
  await expect(page).toHaveURL(/\/student$/);
});

test("fee-hold student: live classification, validation, withheld save, publish needs confirmation, edit after publish", async ({ page }) => {
  const id = await createAssessment({ title: SE, module: "SE301 - Marks", programme_code: "BSC-SE", deadline_days: -2 });
  await createSubmission({ student_id: "SMS-2026-0002", assessment_id: id, file_name: "p.pdf", is_late: true, minutes_after_deadline: 30 });
  await staff(page, `/staff/marksheet?assessment_id=${id}`);

  const row = page.getByRole("row", { name: /SMS-2026-0002/ });
  await expect(row).toContainText("LATE");
  await expect(row).toContainText("Not graded · Fee Hold");
  await page.getByRole("link", { name: "Grade Priya Nair" }).click();
  const d = page.getByRole("dialog", { name: "Grade & Result Control" });
  await expect(d.getByRole("alert")).toContainText("Fee Hold Warning");
  await expect(d.getByRole("alert")).toContainText("£4,500.00");

  // live classification while typing
  const live = d.getByTestId("live-classification");
  const score = d.getByLabel("Numeric Score (0–100)");
  for (const [value, text] of [["64", "Merit · 60–69"], ["39", "Fail · 0–39"], ["40", "Pass · 40–59"], ["70", "Distinction · 70–100"], ["100", "Distinction"], ["0", "Fail"]]) {
    await score.fill(value);
    await expect(live).toContainText(text);
  }
  await score.fill("");
  await expect(live).toContainText("Enter a score");

  // validation
  for (const bad of ["abc", "101", "64.5", "-1"]) {
    await score.fill(bad);
    await d.getByRole("button", { name: "Save", exact: true }).click();
    await expect(d.locator("#score-error")).toBeVisible();
    await expect(page.getByRole("row", { name: /SMS-2026-0002/ })).toContainText("Not graded");
  }

  // save withheld with a reason
  await score.fill("64");
  await d.getByLabel(/Withhold Reason/).fill("Withheld due to overdue tuition balance");
  await d.getByRole("button", { name: "Save", exact: true }).click();
  await expect(notice(page, "Grade saved.")).toBeVisible();
  const saved = page.getByRole("row", { name: /SMS-2026-0002/ });
  await expect(saved).toContainText("64");
  await expect(saved).toContainText("Merit");
  await expect(saved).toContainText("Withheld · Fee Hold");

  // publishing needs the explicit fee-hold confirmation
  const d2 = page.getByRole("dialog", { name: "Grade & Result Control" });
  await d2.getByText("Published", { exact: true }).click();
  await d2.getByRole("button", { name: "Save", exact: true }).click();
  await expect(d2.getByText(/overdue balance of £4,500\.00\. Tick the box to publish anyway/)).toBeVisible();
  await expect(page.getByRole("row", { name: /SMS-2026-0002/ })).toContainText("Withheld"); // nothing changed
  await d2.getByLabel(/I understand there is a fee hold/).check();
  await d2.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("row", { name: /SMS-2026-0002/ })).toContainText("Published");

  // edit AFTER publication: score and classification change, still published
  const d3 = page.getByRole("dialog", { name: "Grade & Result Control" });
  await d3.getByLabel("Numeric Score (0–100)").fill("82");
  await d3.getByLabel(/I understand there is a fee hold/).check();
  await d3.getByRole("button", { name: "Save", exact: true }).click();
  const edited = page.getByRole("row", { name: /SMS-2026-0002/ });
  await expect(edited).toContainText("82");
  await expect(edited).toContainText("Distinction");
  await expect(edited).toContainText("Published");
});

test("no-hold students publish freely; Save & Next walks the list; bulk publish skips nobody it shouldn't", async ({ page }) => {
  const id = await createAssessment({ title: CS, module: "CS501 - Marks", programme_code: "BSC-CS", deadline_days: -2 });
  await createActiveStudent({ email: `${PREFIX}b@example.com`, full_name: `Mark Bee ${RUN}`, student_id: "SMS-2099-0001" });
  await createActiveStudent({ email: `${PREFIX}c@example.com`, full_name: `Mark Cee ${RUN}`, student_id: "SMS-2099-0002" });
  await staff(page, `/staff/marksheet?assessment_id=${id}&search=${encodeURIComponent(`Mark `)}`);
  await expect(page.getByRole("row", { name: /Mark Bee/ })).toContainText("Missing");

  // Save & Next moves to the next student in the list
  await page.getByRole("link", { name: `Grade Mark Bee ${RUN}` }).click();
  const d = page.getByRole("dialog", { name: "Grade & Result Control" });
  await expect(d.getByRole("alert")).toHaveCount(0); // no fee hold, no warning
  await d.getByLabel("Numeric Score (0–100)").fill("45");
  await d.getByRole("button", { name: /Save & Next Student/ }).click();
  await expect(notice(page, "Grade saved.")).toBeVisible();
  const next = page.getByRole("dialog", { name: "Grade & Result Control" });
  await expect(next).toContainText(`Mark Cee ${RUN}`);
  await next.getByLabel("Numeric Score (0–100)").fill("91");
  await expect(next.getByRole("button", { name: /Save & Next Student/ })).toHaveCount(0); // last in the list
  await next.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("row", { name: /Mark Bee/ })).toContainText("Pass");
  await expect(page.getByRole("row", { name: /Mark Bee/ })).toContainText("Withheld");

  // bulk publish both (neither has a fee hold)
  const bulk = page.getByRole("button", { name: /Bulk Publish Eligible/ });
  await expect(bulk).toContainText("(2)");
  await bulk.click();
  await expect(notice(page, "2 results published. Fee-hold students and results withheld with a reason were skipped.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Mark Bee/ })).toContainText("Published");
  await expect(page.getByRole("row", { name: /Mark Cee/ })).toContainText("Published");
  await expect(page.getByRole("button", { name: /Bulk Publish Eligible/ })).toBeDisabled(); // nothing left to publish

  // filters
  await page.getByLabel("Filter by classification").selectOption("DISTINCTION");
  await expect(page).toHaveURL(/classification=DISTINCTION/);
  await expect(page.getByRole("row", { name: /Mark Cee/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Mark Bee/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Reset filters" }).click();
  await page.getByLabel("Filter by publication").selectOption("false");
  await expect(page.getByText("No students match these filters.")).toBeVisible();
});

test("fee-hold filter, assessment picker and garbage params", async ({ page }) => {
  const id = await createAssessment({ title: `E2E Marks Filter ${RUN}`, module: "SE302 - Filter", programme_code: "BSC-SE", deadline_days: -3 });
  await staff(page, `/staff/marksheet?assessment_id=${id}`);
  await page.getByText("Fee Hold Only").click();
  await expect(page).toHaveURL(/fee_hold=1/);
  await expect(page.getByRole("row", { name: /SMS-2026-0002/ })).toBeVisible();
  await page.getByRole("link", { name: "Reset filters" }).click();

  await page.goto("/staff/marksheet?assessment_id=does-not-exist&page=abc&limit=9999&classification=BOGUS");
  await expect(page.getByRole("heading", { name: "Marksheet & Grades" })).toBeVisible(); // falls back to the latest assessment
  await page.goto(`/staff/marksheet?assessment_id=${id}&drawer=grade&id=does-not-exist`);
  await expect(page.getByText("That student or assessment could not be found.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a tampered return_to cannot redirect off-site", async ({ page }) => {
  const id = await createAssessment({ title: `E2E Marks Redirect ${RUN}`, module: "SE303 - Redirect", programme_code: "BSC-SE", deadline_days: -4 });
  await staff(page, `/staff/marksheet?assessment_id=${id}`);
  await page.getByRole("link", { name: "Grade Priya Nair" }).click();
  await page.locator('input[name="return_to"]').first().evaluate((el: HTMLInputElement) => {
    el.value = "https://evil.example/staff/marksheet";
  });
  await page.getByLabel("Numeric Score (0–100)").fill("55");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(notice(page, "Grade saved.")).toBeVisible();
  await expect(page).toHaveURL(/localhost:\d+\/staff\/marksheet/);
  await expect(page).not.toHaveURL(/evil\.example/);
});
