import { expect, test, type Page } from "@playwright/test";
import { DEMO, createAssessment, deleteAssessmentsByTitlePrefix, resetRateLimits } from "./helpers";

const RUN = Date.now().toString(36);
const PRIYA = { id: "SMS-2026-0002", pw: DEMO.student.pw }; // BSC-SE, ENROLLED
const pdf = (extra = "") => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${extra}%%EOF\n`);
const docx = () => Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.from("[Content_Types].xml word/document.xml")]);
const title = (n: string) => `E2E Upload ${n} ${RUN}`;

test.beforeEach(async () => {
  await resetRateLimits();
});
test.afterAll(async () => {
  await deleteAssessmentsByTitlePrefix("E2E Upload");
  await resetRateLimits();
});

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email or Student ID").fill(PRIYA.id);
  await page.getByLabel("Password", { exact: true }).fill(PRIYA.pw);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/\/student$/);
}
const list = (page: Page, t: string) => page.goto(`/student/assessments?search=${encodeURIComponent(t)}`);
const openDrawer = async (page: Page, t: string, action: "Upload" | "Resubmit" | "Submit Late" = "Upload") => {
  await page.getByRole("link", { name: `${action === "Submit Late" ? "Upload" : action} ${t}` }).click();
  return page.getByRole("dialog", { name: "Submit Assessment Work" });
};
const noticeBar = (page: Page, text: string) => page.locator('main [role="status"]').filter({ hasText: text });

test("submit, then replace before the deadline; the download returns exactly what was uploaded", async ({ page }) => {
  const t = title("Replace");
  await createAssessment({ title: t, module: "SE950 - Upload", programme_code: "BSC-SE", deadline_days: 3 });
  await signIn(page);
  await list(page, t);
  const row = page.getByRole("row", { name: new RegExp(t) });
  await expect(row).toContainText("Not Submitted");

  const d = await openDrawer(page, t);
  await expect(d).toContainText("Resubmissions permitted before the deadline");
  await expect(d.getByRole("button", { name: "Submit Work" })).toBeDisabled(); // nothing chosen yet
  const first = pdf("first version");
  await d.getByLabel("Submission file").setInputFiles({ name: "My Essay (v1).pdf", mimeType: "application/pdf", buffer: first });
  await expect(d.getByTestId("chosen-file")).toContainText("My Essay (v1).pdf");
  await d.getByRole("button", { name: "Submit Work" }).click();

  await expect(noticeBar(page, "Your work was submitted.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toContainText("Submitted On Time");
  const href1 = await row.getByRole("link", { name: /Download/ }).getAttribute("href");
  const dl1 = await page.request.get(href1!);
  expect(dl1.status()).toBe(200);
  expect(Buffer.from(await dl1.body()).equals(first)).toBe(true);

  // replace with a DOCX
  const d2 = await openDrawer(page, t, "Resubmit");
  await expect(d2).toContainText("Current file: My Essay (v1).pdf");
  await expect(d2).toContainText("will be replaced upon upload");
  const second = docx();
  await d2.getByLabel("Submission file").setInputFiles({ name: "final-draft.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: second });
  await d2.getByRole("button", { name: "Replace Work" }).click();
  await expect(noticeBar(page, "Your submission was replaced.")).toBeVisible();
  await expect(row).toContainText("final-draft.docx");
  const dl2 = await page.request.get((await row.getByRole("link", { name: /Download/ }).getAttribute("href"))!);
  expect(Buffer.from(await dl2.body()).equals(second)).toBe(true);
  expect(dl2.headers()["content-disposition"]).toContain("final-draft.docx");
});

test("bad files are refused with a clear reason and nothing is submitted", async ({ page }) => {
  const t = title("Reject");
  await createAssessment({ title: t, module: "SE951 - Reject", programme_code: "BSC-SE", deadline_days: 3 });
  await signIn(page);
  await list(page, t);
  const row = page.getByRole("row", { name: new RegExp(t) });
  const d = await openDrawer(page, t);
  const file = d.getByLabel("Submission file");
  const submit = d.getByRole("button", { name: "Submit Work" });
  const err = d.locator("#upload-error");

  // wrong extension: caught in the browser, so the button never enables
  await file.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(err).toHaveText("Only PDF and DOCX files are accepted.");
  await expect(submit).toBeDisabled();
  // empty file
  await file.setInputFiles({ name: "empty.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
  await expect(err).toHaveText("The file is empty.");
  // over the limit
  await file.setInputFiles({ name: "huge.pdf", mimeType: "application/pdf", buffer: Buffer.concat([pdf(), Buffer.alloc(10 * 1024 * 1024 + 1, 0x20)]) });
  await expect(err).toHaveText("The file is too large. The limit is 10 MB.");
  await expect(submit).toBeDisabled();

  // passes the browser's check (.pdf) but the real bytes are not a PDF: the server refuses it
  await file.setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("this is just text, not a pdf") });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole("dialog", { name: "Submit Assessment Work" }).locator("#upload-error")).toHaveText("Only PDF and DOCX files are accepted.");
  // after a refusal the form resets: the stale file must not linger with an enabled button
  await expect(d.getByTestId("chosen-file")).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await expect(err).toHaveCount(1); // the server's message stays visible until a new file is picked
  // a DOCX renamed to .pdf: extension does not match the content
  await file.setInputFiles({ name: "renamed.pdf", mimeType: "application/pdf", buffer: docx() });
  await submit.click();
  await expect(err).toHaveText("The file extension does not match its content.");

  // picking a good file clears the old message and enables the button again
  await file.setInputFiles({ name: "good.pdf", mimeType: "application/pdf", buffer: pdf() });
  await expect(err).toHaveCount(0);
  await expect(submit).toBeEnabled();

  await page.goto(`/student/assessments?search=${encodeURIComponent(t)}`);
  await expect(row).toContainText("Not Submitted");
  await expect(row.getByRole("link", { name: /Download/ })).toHaveCount(0);
});

test("a 9 MB PDF uploads: the Server Action body limit allows files up to the configured maximum", async ({ page }) => {
  test.setTimeout(90_000);
  const t = title("Large");
  await createAssessment({ title: t, module: "SE952 - Large", programme_code: "BSC-SE", deadline_days: 3 });
  await signIn(page);
  await list(page, t);
  const d = await openDrawer(page, t);
  const big = Buffer.concat([pdf(), Buffer.alloc(9 * 1024 * 1024, 0x20)]);
  await d.getByLabel("Submission file").setInputFiles({ name: "thesis.pdf", mimeType: "application/pdf", buffer: big });
  await expect(d.getByTestId("chosen-file")).toContainText("9.0 MB");
  await d.getByRole("button", { name: "Submit Work" }).click();
  await expect(noticeBar(page, "Your work was submitted.")).toBeVisible({ timeout: 60_000 });
  const href = await page.getByRole("row", { name: new RegExp(t) }).getByRole("link", { name: /Download/ }).getAttribute("href");
  const dl = await page.request.get(href!);
  expect(Buffer.from(await dl.body()).length).toBe(big.length);
});

test("after the deadline: a first submission is late and then final; an existing one cannot be replaced", async ({ page }) => {
  const t = title("Late");
  const id = await createAssessment({ title: t, module: "SE953 - Late", programme_code: "BSC-SE", deadline_days: -1 });
  await signIn(page);
  await list(page, t);
  const row = page.getByRole("row", { name: new RegExp(t) });
  await expect(row.getByRole("link", { name: `Upload ${t}` })).toHaveText("Submit Late");
  const d = await openDrawer(page, t, "Submit Late");
  await expect(d).toContainText("marked as late");
  await d.getByLabel("Submission file").setInputFiles({ name: "late-work.pdf", mimeType: "application/pdf", buffer: pdf() });
  await d.getByRole("button", { name: "Submit Work" }).click();
  await expect(noticeBar(page, "Your work was submitted.")).toBeVisible();
  await expect(row).toContainText("Submitted Late");
  await expect(row).toContainText("Final");
  await expect(row.getByRole("link", { name: /^Resubmit/ })).toHaveCount(0);

  // the drawer URL cannot be used to replace a final submission either
  await page.goto(`/student/assessments?drawer=submit&id=${id}`);
  const d2 = page.getByRole("dialog", { name: "Submit Assessment Work" });
  await expect(d2).toContainText("your submission is final");
  await expect(d2.getByLabel("Submission file")).toHaveCount(0);
});

test("another programme's assessment cannot be opened or submitted to", async ({ page }) => {
  const t = title("Other");
  const other = await createAssessment({ title: t, module: "CS954 - Other", programme_code: "BSC-CS", deadline_days: 3 });
  await signIn(page);
  await page.goto(`/student/assessments?drawer=submit&id=${other}`);
  await expect(page.getByText("That assessment could not be found.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await list(page, t);
  await expect(page.getByText("No assessments match these filters.")).toBeVisible();
});

test("overview 'Upload Submission' opens the drawer; filter pills work", async ({ page }) => {
  const t = title("Pill");
  await createAssessment({ title: t, module: "SE955 - Pill", programme_code: "BSC-SE", deadline_days: 1 });
  await signIn(page); // lands on the overview
  const todo = page.getByRole("article", { name: "Open assessments" });
  await expect(todo).toContainText(t); // soonest deadline first, so this one is listed
  await todo.getByRole("link", { name: `Upload ${t}` }).click();
  await expect(page).toHaveURL(/\/student\/assessments\?drawer=submit&id=/);
  await expect(page.getByRole("dialog", { name: "Submit Assessment Work" })).toContainText(t);

  await page.goto("/student/assessments");
  const pills = page.getByRole("navigation", { name: "Filter by status" });
  await expect(pills.getByRole("link")).toHaveText(["All", "Open", "Submitted", "Past Deadline"]);
  await pills.getByRole("link", { name: "Submitted" }).click();
  await expect(page).toHaveURL(/status=SUBMITTED/);
  await expect(pills.getByRole("link", { name: "Submitted" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("region", { name: "Assessments" })).not.toContainText(t);
});
