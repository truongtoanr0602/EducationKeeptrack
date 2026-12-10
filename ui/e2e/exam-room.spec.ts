import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Trạng thái phòng thi (#88) and Gia hạn (#87): the board shows who is connected and how much time each student has left; the student's
// page beats every 30 seconds while it shows. Going offline after 60 quiet seconds is covered by the HTTP test (fake clock).

async function write(page: Page, path: string, data: unknown, method = "POST") {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.fetch(`/api${path}`, { method, data, headers: { "X-CSRF-TOKEN": csrf.token } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

test("the board shows a connected student with the time left, and the page beats while it shows", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeAttached();
  const tag = Math.random().toString(36).slice(2, 7);
  const classroom = await write(page, "/classes", { name: `Phòng thi ${tag}`, subject: "Toán" });
  const student = await write(page, "/students", { name: `Hồ Văn Minh${tag}` });
  await write(page, `/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2026-01-01" });
  const template = await page.request.get(`/api/learning/classes/${classroom.id}/import-template`);
  const csrf = (await (await page.request.get("/api/auth/csrf")).json()).token;
  const imported = await page.request.post(`/api/learning/classes/${classroom.id}/imports?commit=true`, {
    headers: { "X-CSRF-TOKEN": csrf },
    multipart: { file: { name: "mau.xlsx", mimeType: "application/octet-stream", buffer: await template.body() } },
  });
  expect(imported.ok(), await imported.text()).toBeTruthy();
  const learning = `/learning/classes/${classroom.id}`;
  const preview = await write(page, `${learning}/exams/preview`, { counts: [2, 0, 0, 0], lessonFrom: 1, lessonTo: 30, seed: 4 });
  let exam = await write(page, `${learning}/exams`, {
    title: "Đề phòng thi", counts: [2, 0, 0, 0], lessonFrom: 1, lessonTo: 30, durationMinutes: 15,
    questionIds: preview.questions.map((q: { id: string }) => q.id),
  });
  exam = await write(page, `${learning}/exams/${exam.id}/open`, { version: exam.version });

  // The student, on a phone, with the page's clock under the test's control.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const kid = await phone.newPage();
  await kid.clock.install();
  await kid.goto(`/#/lam-bai/${exam.publicToken}`);
  await kid.getByRole("button", { name: /^Minh/ }).click();
  await kid.getByLabel("Mã vào bài", { exact: true }).fill(exam.seats[0].code);
  await kid.getByRole("button", { name: "Vào làm bài" }).click();
  await expect(kid.locator(".take-number")).toContainText("Câu 1");
  const beat = kid.waitForResponse((r) => r.url().endsWith("/attempt/heartbeat") && r.request().method() === "POST");
  await kid.clock.fastForward(31_000);
  const body = await (await beat).json();
  expect(body.attemptStatus).toBe("in_progress");
  expect(Date.parse(body.deadline)).toBeGreaterThan(Date.parse(body.now));

  await page.goto(`/?exam=${exam.id}#/classes/${classroom.id}/learning/tests/exams`);
  const row = page.getByRole("row", { name: new RegExp(`Hồ Văn Minh${tag}`) });
  await expect(row).toContainText("Đang kết nối");
  await expect(row).toContainText(/còn 1[45]:\d\d/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  const axe = await new AxeBuilder({ page }).include(".seats-board").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await phone.close();
});

// Gia hạn (#87): the teacher adds ten minutes to one student; the student's clock moves on the next heartbeat.
test("the teacher adds time to a student and the student's clock follows within a heartbeat", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeAttached();
  const tag = Math.random().toString(36).slice(2, 7);
  const classroom = await write(page, "/classes", { name: `Gia hạn ${tag}`, subject: "Toán" });
  const student = await write(page, "/students", { name: `Lý Văn Khoa${tag}` });
  await write(page, `/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2026-01-01" });
  const template = await page.request.get(`/api/learning/classes/${classroom.id}/import-template`);
  const csrf = (await (await page.request.get("/api/auth/csrf")).json()).token;
  const imported = await page.request.post(`/api/learning/classes/${classroom.id}/imports?commit=true`, {
    headers: { "X-CSRF-TOKEN": csrf },
    multipart: { file: { name: "mau.xlsx", mimeType: "application/octet-stream", buffer: await template.body() } },
  });
  expect(imported.ok(), await imported.text()).toBeTruthy();
  const learning = `/learning/classes/${classroom.id}`;
  const preview = await write(page, `${learning}/exams/preview`, { counts: [2, 0, 0, 0], lessonFrom: 1, lessonTo: 30, seed: 6 });
  let exam = await write(page, `${learning}/exams`, {
    title: "Đề gia hạn", counts: [2, 0, 0, 0], lessonFrom: 1, lessonTo: 30, durationMinutes: 15,
    questionIds: preview.questions.map((q: { id: string }) => q.id),
  });
  exam = await write(page, `${learning}/exams/${exam.id}/open`, { version: exam.version });

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const kid = await phone.newPage();
  await kid.clock.install();
  await kid.goto(`/#/lam-bai/${exam.publicToken}`);
  await kid.getByRole("button", { name: /^Khoa/ }).click();
  await kid.getByLabel("Mã vào bài", { exact: true }).fill(exam.seats[0].code);
  await kid.getByRole("button", { name: "Vào làm bài" }).click();
  await expect(kid.getByRole("timer")).toContainText(/⏱ 1[45]:/);

  await page.goto(`/?exam=${exam.id}#/classes/${classroom.id}/learning/tests/exams`);
  const row = page.getByRole("row", { name: new RegExp(`Lý Văn Khoa${tag}`) });
  await row.getByRole("button", { name: "Thêm giờ" }).click();
  const dialog = page.getByRole("dialog", { name: `Thêm giờ cho Lý Văn Khoa${tag}` });
  await dialog.getByRole("button", { name: "10 phút", exact: true }).click();
  const axe = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await dialog.getByRole("button", { name: "Thêm 10 phút" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("+10 phút");
  await expect(row).toContainText(/còn 2[45]:\d\d/);

  // The next heartbeat brings the new deadline; no reload.
  const beat = kid.waitForResponse((r) => r.url().endsWith("/attempt/heartbeat"));
  await kid.clock.fastForward(31_000);
  await beat;
  await expect(kid.getByRole("timer")).toContainText(/⏱ 2[45]:/);
  await phone.close();
});
