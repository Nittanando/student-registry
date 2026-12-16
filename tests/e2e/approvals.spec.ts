import { expect, test, type Page } from "@playwright/test";
import {
  APPLICANT_PASSWORD,
  DEMO,
  createApplicant,
  deleteUsersByEmailPrefix,
  resetRateLimits,
} from "./helpers";

const RUN = Date.now().toString(36);
const PREFIX = `e2e-appr-${RUN}-`;
const email = (n: string) => `${PREFIX}${n}@example.com`;
const NOT_APPROVED = "Your registration was not approved. Please contact the Registry Office.";
const alert = (page: Page) => page.locator('main [role="alert"], main [role="status"]');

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

async function staffOnQueue(page: Page, search: string, extra = "") {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await page.goto(`/staff/approvals?search=${encodeURIComponent(search)}${extra}`);
  await expect(page.getByRole("heading", { name: "Self-Registration Approvals" })).toBeVisible();
}

test("route guards: anonymous and students cannot reach the queue", async ({ page }) => {
  await page.goto("/staff/approvals");
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, DEMO.student.id, DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/staff/approvals");
  await expect(page).toHaveURL(/\/student$/);
});

test("staff shell: sidebar navigation, active item and pending badge", async ({ page }) => {
  await createApplicant({ email: email("badge"), full_name: "Badge Test" });
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  const nav = page.getByRole("navigation", { name: "Registry navigation" });
  await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  for (const name of ["Student Directory", "Pending Approvals", "Fees & Payments", "Assessments", "Marksheet & Grades"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  await expect(nav.getByRole("status")).toBeVisible(); // pending count badge
  await nav.getByRole("link", { name: /Pending Approvals/ }).click();
  await expect(page).toHaveURL(/\/staff\/approvals$/);
  await expect(nav.getByRole("link", { name: /Pending Approvals/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Pending Approvals");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("review drawer is URL-driven, keeps filters, and closes with the button or Escape", async ({ page }) => {
  await createApplicant({ email: email("drawer"), full_name: "Drawer Person" });
  await staffOnQueue(page, `${PREFIX}drawer`);

  await page.getByRole("link", { name: "Review Drawer Person" }).click();
  await expect(page).toHaveURL(/drawer=view&id=/);
  await expect(page).toHaveURL(new RegExp(`search=${encodeURIComponent(`${PREFIX}drawer`).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  const drawer = page.getByRole("dialog", { name: "Review Student Registration" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Drawer Person")).toBeVisible();
  await expect(drawer.getByText("Pending Verification")).toBeVisible();
  await expect(drawer.getByText(/will assign ID\s*SMS-\d{4}-\d{4}/)).toBeVisible();
  await expect(drawer.getByText("BSc Computer Science")).toBeVisible();

  await drawer.getByRole("link", { name: "Close panel" }).click();
  await expect(drawer).toBeHidden();
  await expect(page).not.toHaveURL(/drawer=/);
  await expect(page).toHaveURL(/search=/); // filter survives

  await page.getByRole("link", { name: "Review Drawer Person" }).click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page).not.toHaveURL(/drawer=/);
});

test("approving assigns a Student ID and fee account, and the student can then sign in", async ({ page, browser }) => {
  await createApplicant({ email: email("approve"), full_name: "Approve Me" });
  await staffOnQueue(page, `${PREFIX}approve`);
  await page.getByRole("link", { name: "Review Approve Me" }).click();
  await page.getByRole("button", { name: "Approve & Enrol Student" }).click();

  await expect(page).toHaveURL(/notice=approved/);
  await expect(page).not.toHaveURL(/drawer=/);
  const notice = alert(page).filter({ hasText: "Registration approved." });
  await expect(notice).toBeVisible();
  const studentId = (await notice.innerText()).match(/SMS-\d{4}-\d{4}/)?.[0];
  expect(studentId).toBeTruthy();
  await expect(page.getByRole("link", { name: "Review Approve Me" })).toHaveCount(0); // left the queue

  // The applicant signs in (separate browser context = separate session) with the new ID.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other, studentId!, APPLICANT_PASSWORD);
  await expect(other).toHaveURL(/\/student$/);
  await expect(other.getByRole("heading", { name: "Welcome back, Approve Me" })).toBeVisible();
  await ctx.close();
});

test("rejecting stores a staff-only reason, blocks login, and the applicant can be re-approved", async ({ page, browser }) => {
  await createApplicant({ email: email("reject"), full_name: "Reject Me" });
  await staffOnQueue(page, `${PREFIX}reject`);
  await page.getByRole("link", { name: "Review Reject Me" }).click();
  await page.getByLabel(/Rejection reason/).fill("Could not verify identity");
  await page.getByRole("button", { name: "Reject", exact: true }).click();

  await expect(page).toHaveURL(/notice=rejected/);
  await expect(alert(page).filter({ hasText: "Registration rejected." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review Reject Me" })).toHaveCount(0);

  // Applicant sees only the generic message, never the reason.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other, email("reject"), APPLICANT_PASSWORD);
  await expect(other.locator('main [role="alert"]')).toHaveText(NOT_APPROVED);
  await expect(other.locator("body")).not.toContainText("Could not verify identity");
  await ctx.close();

  // Staff: Rejected tab shows the reason and offers re-approval.
  await page.getByRole("tab", { name: /Rejected/ }).click();
  await expect(page).toHaveURL(/account_status=REJECTED/);
  await page.getByRole("link", { name: "Review Reject Me" }).click();
  const drawer = page.getByRole("dialog", { name: "Review Student Registration" });
  await expect(drawer.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Could not verify identity")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Reject", exact: true })).toHaveCount(0);
  await drawer.getByRole("button", { name: "Re-approve & Enrol Student" }).click();
  await expect(alert(page).filter({ hasText: "Registration approved." })).toBeVisible();

  const ctx2 = await browser.newContext();
  const again = await ctx2.newPage();
  await signIn(again, email("reject"), APPLICANT_PASSWORD);
  await expect(again).toHaveURL(/\/student$/);
  await ctx2.close();
});

test("a tampered return_to can never redirect off-site", async ({ page }) => {
  await createApplicant({ email: email("redirect"), full_name: "Redirect Test" });
  await staffOnQueue(page, `${PREFIX}redirect`);
  await page.getByRole("link", { name: "Review Redirect Test" }).click();
  await page.locator('input[name="return_to"]').evaluate((el: HTMLInputElement) => {
    el.value = "https://evil.example/staff/approvals";
  });
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(page).toHaveURL(/localhost:\d+\/staff\/approvals/);
  await expect(page).not.toHaveURL(/evil\.example/);
});

test("search and programme filters work and reset to page 1", async ({ page }) => {
  await createApplicant({ email: email("f-cs"), full_name: "Filter Alpha", programme_code: "BSC-CS" });
  await createApplicant({ email: email("f-ds"), full_name: "Filter Beta", programme_code: "MSC-DS" });
  await staffOnQueue(page, `${PREFIX}f-`);
  await expect(page.getByRole("link", { name: "Review Filter Alpha" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review Filter Beta" })).toBeVisible();

  await page.getByLabel("Filter by programme").selectOption({ label: "MSC-DS" });
  await expect(page).toHaveURL(/programme_id=/);
  await expect(page.getByRole("link", { name: "Review Filter Beta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review Filter Alpha" })).toHaveCount(0);

  await page.getByLabel("Search applicant name or email").fill("nothing-matches-this");
  await page.getByLabel("Search applicant name or email").press("Enter");
  await expect(page.getByText("No applications match these filters.")).toBeVisible();
});

test("pagination is URL-synced, 1-indexed, and keeps the filter", async ({ page }) => {
  for (let i = 0; i < 12; i++) {
    await createApplicant({ email: email(`pg${String(i).padStart(2, "0")}`), full_name: `Paged ${String(i).padStart(2, "0")}`, age_seconds: 1000 - i });
  }
  await staffOnQueue(page, `${PREFIX}pg`);
  const rows = page.getByRole("link", { name: /^Review Paged/ });
  await expect(rows).toHaveCount(10);
  await expect(page.getByText("Showing 1–10 of 12 · Page 1 of 2")).toBeVisible();
  await expect(page.getByRole("link", { name: "Previous page" })).toHaveCount(0);

  await page.getByRole("link", { name: "Next page" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page).toHaveURL(/search=/);
  await expect(rows).toHaveCount(2);
  await expect(page.getByText("Showing 11–12 of 12 · Page 2 of 2")).toBeVisible();
  await expect(page.getByRole("link", { name: "Next page" })).toHaveCount(0);

  // Out-of-range or garbage page values fall back instead of erroring.
  await page.goto(`/staff/approvals?search=${PREFIX}pg&page=abc&limit=9999`);
  await expect(page.getByText("Showing 1–10 of 12 · Page 1 of 2")).toBeVisible();
});

test("a stale second approval shows a friendly notice", async ({ page, browser }) => {
  await createApplicant({ email: email("stale"), full_name: "Stale Person" });
  await staffOnQueue(page, `${PREFIX}stale`);
  await page.getByRole("link", { name: "Review Stale Person" }).click();

  // Another staff session approves the same applicant first.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await staffOnQueue(other, `${PREFIX}stale`);
  await other.getByRole("link", { name: "Review Stale Person" }).click();
  await other.getByRole("button", { name: "Approve & Enrol Student" }).click();
  await expect(other).toHaveURL(/notice=approved/);
  await ctx.close();

  await page.getByRole("button", { name: "Approve & Enrol Student" }).click();
  await expect(alert(page).filter({ hasText: "already processed" })).toBeVisible();
});
