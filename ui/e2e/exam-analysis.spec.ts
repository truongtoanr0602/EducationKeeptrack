import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Phân tích câu (#89) and Xuất kết quả (#90): after closing, the teacher sees how each question went, downloads the
// results and opens one student's work.

async function write(page: Page, path: string, data: unknown, method = "POST") {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.fetch(`/api${path}`, { method, data, headers: { "X-CSRF-TOKEN": csrf.token } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

async function studentPost(kid: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await kid.get("/api/auth/csrf")).json();
  const response = await kid.post(`/api${path}`, { data, headers: { "X-CSRF-TOKEN": csrf.token } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

test("the teacher reads the item analysis and opens one student's work", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeAttached();
  const tag = Math.random().toString(36).slice(2, 7);
  const classroom = await write(page, "/classes", { name: `Phân tích ${tag}`, subject: "Toán" });
  const names = [`Lê An ${tag}`, `Phạm Bình ${tag}`];
  for (const name of names) {
    const student = await write(page, "/students", { name });
    await write(page, `/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2026-01-01" });
  }
  const template = await page.request.get(`/api/learning/classes/${classroom.id}/import-template`);
  const csrf = (await (await page.request.get("/api/auth/csrf")).json()).token;
  const imported = await page.request.post(`/api/learning/classes/${classroom.id}/imports?commit=true`, {
    headers: { "X-CSRF-TOKEN": csrf },
    multipart: { file: { name: "mau.xlsx", mimeType: "application/octet-stream", buffer: await template.body() } },
  });
  expect(imported.ok(), await imported.text()).toBeTruthy();
  const learning = `/learning/classes/${classroom.id}`;
  const preview = await write(page, `${learning}/exams/preview`, { counts: [3, 0, 0, 0], lessonFrom: 1, lessonTo: 30, seed: 3 });
  let exam = await write(page, `${learning}/exams`, {
    title: "Đề phân tích", counts: [3, 0, 0, 0], lessonFrom: 1, lessonTo: 30, durationMinutes: 15,
    questionIds: preview.questions.map((q: { id: string }) => q.id),
  });
  exam = await write(page, `${learning}/exams/${exam.id}/open`, { version: exam.version });
  const first = exam.items[0];
  const key: string[] = first.answer.map((a: string[]) => a[0]);
  for (const [i, seat] of exam.seats.entries()) {
    const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
    await studentPost(context.request, `/exam-take/${exam.publicToken}/join`, { studentId: seat.studentId, code: seat.code });
    const values = i === 0 ? key : key.map(() => "khác");
    await studentPost(context.request, `/exam-take/${exam.publicToken}/attempt/submit`, { answers: [{ order: first.order, values }] });
    await context.close();
  }
  exam = await (await page.request.get(`/api${learning}/exams/${exam.id}`)).json();
  await write(page, `${learning}/exams/${exam.id}/close`, { version: exam.version });

  await page.goto(`/?exam=${exam.id}#/classes/${classroom.id}/learning/tests/exams`);
  const card = page.getByRole("region", { name: "Phân tích câu" });
  await expect(card).toContainText("Tính trên 2 bài đã nộp");
  await card.getByLabel("Sắp xếp").selectOption("order");
  const firstRow = card.locator(".analysis-list > li").first();
  await expect(firstRow).toContainText(`Câu ${first.order}`);
  await expect(firstRow).toContainText("Đúng 1 (50%) · Sai 1 · Bỏ trống 0");
  await expect(card.locator(".analysis-list > li").nth(1)).toContainText("Bỏ trống 2");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  const axe = await new AxeBuilder({ page }).include(".item-analysis").include(".seats-board").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

  // Xuất kết quả (#90).
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Xuất Excel" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^de-phan-tich-ket-qua-\d{4}-\d{2}-\d{2}\.xlsx$/);

  await page.getByRole("button", { name: names[1] }).click();
  const work = page.getByRole("dialog", { name: `Bài làm của ${names[1]}` });
  await expect(work).toContainText("Làm đúng hết 0/3 câu");
});
