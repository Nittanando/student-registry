import { expect, test, type Page } from "@playwright/test";
import { DEMO, deleteUsersByEmailPrefix, resetRateLimits } from "./helpers";

const RUN = Date.now().toString(36);
const PREFIX = `e2e-stu-${RUN}-`;
const email = (n: string) => `${PREFIX}${n}@example.com`;
const PASSWORD = "Enrolled#2026";
const notice = (page: Page, text: string | RegExp) => page.locator('main [role="status"], main [role="alert"]').filter({ hasText: text });

test.beforeEach(async () => {
  await resetRateLimits();
});
test.afterAll(async () => {
  await deleteUsersByEmailPrefix(PREFIX);
  await resetRateLimits();
});

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email or Student ID").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}
async function staff(page: Page, query = "") {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await page.goto(`/staff/students${query}`);
  await expect(page.getByRole("heading", { name: "Student Directory" })).toBeVisible();
}

test("route guards: anonymous and students are turned away", async ({ page }) => {
  await page.goto("/staff/students");
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, DEMO.student.id, DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/staff/students");
  await expect(page).toHaveURL(/\/student$/);
});

test("directory shows KPIs and seeded students with fee columns, and hides pending applicants", async ({ page }) => {
  await staff(page);
  const kpis = page.getByRole("region", { name: "Directory summary" });
  for (const label of ["Total Students", "Enrolled", "Fee Holds", "Deferred"]) await expect(kpis.getByText(label, { exact: true })).toBeVisible();
  const david = page.getByRole("row", { name: /SMS-2026-0001/ });
  await expect(david).toContainText("David Chen");
  await expect(david).toContainText("Enrolled");
  await expect(david).toContainText("£0.00"); // fully paid: outstanding 0
  const priya = page.getByRole("row", { name: /SMS-2026-0002/ });
  await expect(priya).toContainText("£4,500.00"); // overdue balance
  await expect(page.getByText("unapproved@student.edu")).toHaveCount(0);
  await expect(page.getByText("rejected@student.edu")).toHaveCount(0);
});

test("enrol a student: validation, success, immediate login, and no duplicate email", async ({ page, browser }) => {
  await staff(page, `?search=${PREFIX}`);
  await page.getByRole("link", { name: "Enrol Student" }).click();
  const drawer = page.getByRole("dialog", { name: "Enrol Student" });
  await expect(drawer).toBeVisible();

  await drawer.getByRole("button", { name: "Enrol Student" }).click(); // empty submit
  await expect(drawer.getByText("Enter the full name.")).toBeVisible();
  await expect(drawer.getByText("Enter a valid email address.")).toBeVisible();
  await expect(drawer.getByText("Select a programme.")).toBeVisible();

  await drawer.getByLabel("Full Name").fill("Nora Fields");
  await drawer.getByLabel("Email Address").fill(email("nora"));
  await drawer.getByLabel("Date of Birth").fill("2004-06-15");
  await drawer.getByLabel("Programme").selectOption({ index: 1 });
  await drawer.getByLabel("Initial Password").fill("short");
  await drawer.getByRole("button", { name: "Enrol Student" }).click();
  await expect(drawer.getByText(/at least/i)).toBeVisible(); // password policy
  await expect(drawer.getByLabel("Full Name")).toHaveValue("Nora Fields"); // values kept
  await expect(drawer.getByLabel("Initial Password")).toHaveValue(""); // password never echoed

  await drawer.getByLabel("Initial Password").fill(PASSWORD);
  await drawer.getByRole("button", { name: "Enrol Student" }).click();
  await expect(page).toHaveURL(/notice=created/);
  const n = notice(page, "Student enrolled.");
  await expect(n).toBeVisible();
  const studentId = (await n.innerText()).match(/SMS-\d{4}-\d{4}/)?.[0];
  expect(studentId).toBeTruthy();
  const view = page.getByRole("dialog", { name: "Nora Fields" });
  await expect(view).toBeVisible();
  await expect(view.getByText(studentId!)).toBeVisible();
  await expect(view.getByText("Unpaid")).toBeVisible();

  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other, studentId!, PASSWORD);
  await expect(other).toHaveURL(/\/student$/);
  await ctx.close();

  // Duplicate email is refused with a field error.
  await page.goto(`/staff/students?drawer=create`);
  const d2 = page.getByRole("dialog", { name: "Enrol Student" });
  await d2.getByLabel("Full Name").fill("Nora Again");
  await d2.getByLabel("Email Address").fill(email("nora"));
  await d2.getByLabel("Date of Birth").fill("2004-06-15");
  await d2.getByLabel("Programme").selectOption({ index: 1 });
  await d2.getByLabel("Initial Password").fill(PASSWORD);
  await d2.getByRole("button", { name: "Enrol Student" }).click();
  await expect(d2.getByText("A user with this email already exists.")).toBeVisible();
});

test("edit a record, change status, and keep filters", async ({ page }) => {
  await staff(page, `?search=${PREFIX}nora`);
  await page.getByRole("link", { name: "View Nora Fields" }).click();
  const view = page.getByRole("dialog", { name: "Nora Fields" });

  await view.getByLabel("Enrolment Status").selectOption("DEFERRED");
  await view.getByRole("button", { name: "Update" }).click();
  await expect(notice(page, "Enrolment status updated.")).toBeVisible();
  await expect(page).toHaveURL(/search=/);
  await expect(page.getByRole("row", { name: /Nora Fields/ })).toContainText("Deferred");

  await page.getByRole("dialog", { name: "Nora Fields" }).getByRole("link", { name: "Edit Record" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Student Record" });
  await expect(edit.getByLabel("Full Name")).toHaveValue("Nora Fields");
  await expect(edit.getByLabel("Programme")).toHaveCount(0); // fixed after enrolment
  await edit.getByLabel("Full Name").fill("Nora Fields-Hart");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(notice(page, "Student record updated.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Nora Fields-Hart" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Nora Fields-Hart/ })).toBeVisible();

  // Cancel/close from edit goes back to the view drawer; Escape closes the view.
  await page.getByRole("link", { name: "Edit Record" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Nora Fields-Hart" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("filters, reset and pagination are URL-driven", async ({ page }) => {
  await staff(page);
  await page.getByLabel("Filter by status").selectOption("DEFERRED");
  await expect(page).toHaveURL(/enrolment_status=DEFERRED/);
  await expect(page.getByRole("row", { name: /Nora Fields-Hart/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /SMS-2026-0001/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Reset filters" }).click();
  await expect(page).not.toHaveURL(/enrolment_status/);
  await expect(page.getByRole("row", { name: /SMS-2026-0001/ })).toBeVisible();

  await page.getByLabel("Search name, email or Student ID").fill("zzz-no-match");
  await page.getByLabel("Search name, email or Student ID").press("Enter");
  await expect(page.getByText("No students match these filters.")).toBeVisible();

  await page.goto("/staff/students?page=abc&limit=9999&enrolment_status=BOGUS");
  await expect(page.getByRole("row", { name: /SMS-2026-0001/ })).toBeVisible(); // garbage falls back to defaults
  await expect(page.getByText(/Showing 1–\d+ of \d+ · Page 1 of/)).toBeVisible();
});

test("a tampered return_to cannot redirect off-site, and unknown ids are handled", async ({ page }) => {
  await staff(page, `?search=${PREFIX}nora`);
  await page.getByRole("link", { name: "View Nora Fields-Hart" }).click();
  await page.locator('input[name="return_to"]').evaluate((el: HTMLInputElement) => {
    el.value = "https://evil.example/staff/students";
  });
  await page.getByRole("button", { name: "Update" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/staff\/students/);

  await page.goto("/staff/students?drawer=view&id=does-not-exist");
  await expect(page.getByRole("heading", { name: "Student Directory" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
