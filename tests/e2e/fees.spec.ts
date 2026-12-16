import { expect, test, type Page } from "@playwright/test";
import { DEMO, deleteUsersByEmailPrefix, resetRateLimits } from "./helpers";

const RUN = Date.now().toString(36);
const PREFIX = `e2e-fee-${RUN}-`;
const NAME = `Fee Payer ${RUN}`;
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
async function staff(page: Page, path: string) {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await page.goto(path);
}

/** Enrols a student through the UI so the test owns a clean fee account (BSc: £9,250). */
async function enrol(page: Page) {
  await page.goto("/staff/students?drawer=create");
  const d = page.getByRole("dialog", { name: "Enrol Student" });
  await d.getByLabel("Full Name").fill(NAME);
  await d.getByLabel("Email Address").fill(`${PREFIX}payer@example.com`);
  await d.getByLabel("Date of Birth").fill("2004-06-15");
  await d.getByLabel("Programme").selectOption({ index: 2 }); // BSC-CS (£9,250), after the disabled placeholder and BA-FIN
  await d.getByLabel("Initial Password").fill("Enrolled#2026");
  await d.getByRole("button", { name: "Enrol Student" }).click();
  await expect(page).toHaveURL(/notice=created/);
}

test("route guards", async ({ page }) => {
  await page.goto("/staff/fees");
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, DEMO.student.id, DEMO.student.pw);
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/staff/fees");
  await expect(page).toHaveURL(/\/student$/);
});

test("ledger shows totals, statuses and an overdue-only filter", async ({ page }) => {
  await staff(page, "/staff/fees");
  const summary = page.getByRole("region", { name: "Fee ledger summary" });
  for (const label of ["Total Billed", "Total Collected", "Overdue Balance"]) await expect(summary.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /SMS-2026-0001/ })).toContainText("Paid");
  const priya = page.getByRole("row", { name: /SMS-2026-0002/ });
  await expect(priya).toContainText("Overdue");
  await expect(priya).toContainText("£4,500.00");

  await page.getByLabel("Filter by payment status").selectOption("OVERDUE");
  await expect(page).toHaveURL(/payment_status=OVERDUE/);
  await expect(page.getByRole("row", { name: /SMS-2026-0002/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /SMS-2026-0001/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Reset filters" }).click();
  await page.getByLabel("Search student name or SMS ID").fill("zzz-nobody");
  await page.getByLabel("Search student name or SMS ID").press("Enter");
  await expect(page.getByText("No fee accounts match these filters.")).toBeVisible();

  await page.goto("/staff/fees?page=abc&limit=9999&payment_status=BOGUS");
  await expect(page.getByRole("row", { name: /SMS-2026-0001/ })).toBeVisible(); // garbage falls back to defaults
});

test("record, guard, void: the full payment lifecycle", async ({ page }) => {
  await signIn(page, DEMO.staff.id, DEMO.staff.pw);
  await expect(page).toHaveURL(/\/staff$/);
  await enrol(page);

  await page.goto(`/staff/fees?search=${encodeURIComponent(NAME)}`);
  await page.getByRole("link", { name: `Record payment for ${NAME}` }).click();
  const drawer = page.getByRole("dialog", { name: "Record Fee Payment" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText(/Total: £9,250\.00 · Paid: £0\.00 · Remaining: £9,250\.00/)).toBeVisible();
  await expect(drawer.getByLabel("Payment Date")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);

  // validation
  await drawer.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(drawer.getByText("Enter an amount.")).toBeVisible();
  await expect(drawer.getByText(/Enter the transaction reference/)).toBeVisible();
  await drawer.getByLabel("Amount (£)").fill("-5");
  await drawer.getByLabel("Reference Number").fill(`TXN-${RUN}-1`);
  await drawer.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(drawer.getByText("Amount must be greater than zero.")).toBeVisible();
  await expect(drawer.getByLabel("Reference Number")).toHaveValue(`TXN-${RUN}-1`); // kept
  await drawer.getByLabel("Amount (£)").fill("0");
  await drawer.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(drawer.getByText("Amount must be greater than zero.")).toBeVisible();

  // overpayment
  await drawer.getByLabel("Amount (£)").fill("9250.01");
  await drawer.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(drawer.getByText(/exceeds the remaining balance of £9250\.00/)).toBeVisible();

  // a partial payment: the balance updates and the table reflects it
  await drawer.getByLabel("Amount (£)").fill("4250.50");
  await drawer.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(notice(page, "Payment recorded.")).toBeVisible();
  const after = page.getByRole("dialog", { name: "Record Fee Payment" });
  await expect(after.getByText(/Paid: £4,250\.50 · Remaining: £4,999\.50/)).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(NAME) })).toContainText("Partial");

  // duplicate reference
  await after.getByLabel("Amount (£)").fill("10");
  await after.getByLabel("Reference Number").fill(`TXN-${RUN}-1`);
  await after.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(after.getByText("This reference number has already been used.")).toBeVisible();

  // Fill Remaining shortcut pays it off
  await after.getByRole("button", { name: /Fill Remaining/ }).click();
  await expect(after.getByLabel("Amount (£)")).toHaveValue("4999.50");
  await after.getByLabel("Reference Number").fill(`TXN-${RUN}-2`);
  await after.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(page.getByRole("row", { name: new RegExp(NAME) })).toContainText("Paid");
  await expect(page.getByRole("button", { name: "Fully paid" })).toBeDisabled();

  // void the second payment (reason required)
  const ledger = page.getByRole("region", { name: "Payment ledger" });
  const second = ledger.getByRole("listitem").filter({ hasText: `TXN-${RUN}-2` });
  await second.getByText("Void payment").click();
  await second.getByRole("button", { name: "Confirm void" }).click(); // blocked by the required reason
  await expect(second.getByLabel("Reason (required)")).toBeVisible();
  await second.getByLabel("Reason (required)").fill("Entered against the wrong student");
  await second.getByRole("button", { name: "Confirm void" }).click();
  await expect(notice(page, "Payment voided.")).toBeVisible();

  const done = page.getByRole("dialog", { name: "Record Fee Payment" });
  await expect(done.getByText(/Paid: £4,250\.50 · Remaining: £4,999\.50/)).toBeVisible();
  const voided = done.getByRole("region", { name: "Payment ledger" }).getByRole("listitem").filter({ hasText: `TXN-${RUN}-2` });
  await expect(voided).toContainText("Voided");
  await expect(voided).toContainText("Entered against the wrong student");
  await expect(voided.getByText("Void payment")).toHaveCount(0); // cannot be voided or edited again
  await expect(page.getByRole("row", { name: new RegExp(NAME) })).toContainText("Partial");

  // the voided reference stays reserved
  await done.getByLabel("Amount (£)").fill("10");
  await done.getByLabel("Reference Number").fill(`TXN-${RUN}-2`);
  await done.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(done.getByText("This reference number has already been used.")).toBeVisible();

  // the directory agrees
  await page.goto(`/staff/students?search=${encodeURIComponent(NAME)}`);
  await expect(page.getByRole("row", { name: new RegExp(NAME) })).toContainText("£4,999.50");
});

test("a tampered return_to cannot redirect off-site; unknown ids are handled", async ({ page }) => {
  await staff(page, "/staff/fees?search=SMS-2026-0002");
  await page.getByRole("link", { name: /Record payment for/ }).click();
  await page.locator('input[name="return_to"]').first().evaluate((el: HTMLInputElement) => {
    el.value = "https://evil.example/staff/fees";
  });
  const d = page.getByRole("dialog", { name: "Record Fee Payment" });
  await d.getByLabel("Amount (£)").fill("0");
  await d.getByLabel("Reference Number").fill(`TXN-${RUN}-evil`);
  await d.getByRole("button", { name: "Confirm Payment" }).click();
  await expect(d.getByText("Amount must be greater than zero.")).toBeVisible();
  await expect(page).not.toHaveURL(/evil\.example/);

  await page.goto("/staff/fees?drawer=pay&id=does-not-exist");
  await expect(page.getByRole("heading", { name: "Fees & Payments" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
