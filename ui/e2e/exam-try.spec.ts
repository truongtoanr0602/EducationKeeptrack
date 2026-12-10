import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Xem thử (#86): the teacher takes the exam as a student would, submits a trial and sees the keys; nothing is stored.

async function write(page: Page, path: string, data: unknown, method = "POST") {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.fetch(`/api${path}`, { method, data, headers: { "X-CSRF-TOKEN": csrf.token } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

test("the teacher tries an exam as a student, submits a trial and nothing changes", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeAttached();
  const tag = Math.random().toString(36).slice(2, 7);
  const classroom = await write(page, "/classes", { name: `Xem thử ${tag}`, subject: "Toán" });
  const student = await write(page, "/students", { name: `Đỗ Bé ${tag}` });
  await write(page, `/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2026-01-01" });
  const template = await page.request.get(`/api/learning/classes/${classroom.id}/import-template`);
  const csrf = (await (await page.request.get("/api/auth/csrf")).json()).token;
  const imported = await page.request.post(`/api/learning/classes/${classroom.id}/imports?commit=true`, {
    headers: { "X-CSRF-TOKEN": csrf },
    multipart: { file: { name: "mau.xlsx", mimeType: "application/octet-stream", buffer: await template.body() } },
  });
  expect(imported.ok(), await imported.text()).toBeTruthy();
  const learning = `/learning/classes/${classroom.id}`;
  const preview = await write(page, `${learning}/exams/preview`, { counts: [3, 0, 0, 0], lessonFrom: 1, lessonTo: 30, seed: 2 });
  const exam = await write(page, `${learning}/exams`, {
    title: "Đề xem thử", counts: [3, 0, 0, 0], lessonFrom: 1, lessonTo: 30, durationMinutes: 15,
    questionIds: preview.questions.map((q: { id: string }) => q.id),
  });

  await page.goto(`/?exam=${exam.id}#/classes/${classroom.id}/learning/tests/exams`);
  await page.getByRole("button", { name: "Xem thử như học sinh" }).click();
  const trial = page.getByRole("region", { name: "Xem thử như học sinh" });
  await expect(trial.getByRole("note")).toContainText("Đang xem thử — không lưu gì");
  await expect(trial.getByRole("timer")).toContainText("/ 15 phút");
  for (let i = 0; i < 3; i++) {
    await expect(trial.locator(".take-number")).toContainText(`Câu ${i + 1}`);
    const choice = trial.getByRole("radio").first();
    if (await choice.count()) await choice.click();
    else await trial.locator(".take-chips button").first().click();
    if (i < 2) await trial.getByRole("button", { name: "Câu sau" }).click();
  }
  await expect(trial).toContainText("Đã làm 3/3");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  const axe = await new AxeBuilder({ page }).include(".take-try").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await trial.getByRole("button", { name: "Nộp thử" }).click();
  await expect(trial.getByRole("heading", { name: "Kết quả nộp thử" })).toBeVisible();
  await expect(trial.getByRole("list", { name: "Đúng theo kỹ năng chính" })).toBeVisible();

  // Nothing was stored: same version, still a draft, nobody seated.
  const after = await (await page.request.get(`/api${learning}/exams/${exam.id}`)).json();
  expect([after.version, after.status, after.seats.length]).toEqual([exam.version, "draft", 0]);
  await trial.getByRole("button", { name: "Thoát xem thử" }).first().click();
  await expect(page.getByRole("heading", { name: "Đề xem thử" })).toBeVisible();
});
