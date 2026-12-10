import { test, expect, type Page } from "@playwright/test";

// Taking an exam on a poor network (#85): answers are kept on the device and sent when the network is back, a reload keeps
// them, a submit whose answer is lost can be pressed again, and when time runs out the waiting answer goes with the submit.

async function write(page: Page, path: string, data: unknown, method = "POST") {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.fetch(`/api${path}`, { method, data, headers: { "X-CSRF-TOKEN": csrf.token } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

async function setup(page: Page, durationMinutes: number | null) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeAttached();
  const tag = Math.random().toString(36).slice(2, 7);
  const classroom = await write(page, "/classes", { name: `Mạng yếu ${tag}`, subject: "Toán" });
  const student = await write(page, "/students", { name: `Lê Bé ${tag}` });
  await write(page, `/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2026-01-01" });
  const template = await page.request.get(`/api/learning/classes/${classroom.id}/import-template`);
  const csrf = (await (await page.request.get("/api/auth/csrf")).json()).token;
  const imported = await page.request.post(`/api/learning/classes/${classroom.id}/imports?commit=true`, {
    headers: { "X-CSRF-TOKEN": csrf },
    multipart: { file: { name: "mau.xlsx", mimeType: "application/octet-stream", buffer: await template.body() } },
  });
  expect(imported.ok(), await imported.text()).toBeTruthy();
  const learning = `/learning/classes/${classroom.id}`;
  const skill = (await (await page.request.get(`/api${learning}/questions`)).json()).skills[0].id as string;
  const option = (key: string, text: string) => ({ key, text, image: null });
  const questions = [];
  for (const [code, stem] of [["MY1", "1 + 1 = ?"], ["MY2", "2 + 2 = ?"]])
    questions.push(
      await write(page, `${learning}/questions`, {
        level: "nhan_biet", primarySkillId: skill, secondarySkillIds: [], version: 0,
        code: `${code}${tag}`, type: "single_choice", stem, points: 1,
        options: [option("A", "2"), option("B", "4"), option("C", "6")], answer: [["A"]],
      }),
    );
  let exam = await write(page, `${learning}/exams`, {
    title: "Đề mạng yếu", counts: [2, 0, 0, 0], skillIds: [skill], durationMinutes,
    questionIds: questions.map((q: { id: string }) => q.id),
  });
  exam = await write(page, `${learning}/exams/${exam.id}/open`, { version: exam.version });
  const code = exam.seats.find((x: { studentId: string }) => x.studentId === student.id).code as string;
  const seat = async () =>
    (await (await page.request.get(`/api${learning}/exams/${exam.id}`)).json()).seats.find(
      (x: { studentId: string }) => x.studentId === student.id,
    ) as { attemptStatus: string; answered: number; submittedAt: string | null };
  return { token: exam.publicToken as string, code, student, seat };
}

async function join(page: Page, token: string, name: string, code: string) {
  await page.goto(`/#/lam-bai/${token}`);
  await page.getByRole("button", { name: new RegExp(`^${name.split(" ").at(-1)}`) }).click();
  await page.getByLabel("Mã vào bài", { exact: true }).fill(code);
  await page.getByRole("button", { name: "Vào làm bài" }).click();
  await expect(page.locator(".take-number")).toContainText("Câu 1");
}

test("an answer chosen offline is kept through a reload and saved when the network is back; submitting twice is safe", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { token, code, student, seat } = await setup(page, 30);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const kid = await phone.newPage();
  await join(kid, token, student.name, code);

  // Offline: the answer shows, the page says it is kept on the device and keeps trying.
  await phone.setOffline(true);
  await kid.getByRole("radio").first().click();
  await expect(kid.getByRole("alert").filter({ hasText: "Máy đang mất mạng, bài vẫn được giữ trong máy." })).toBeVisible();
  await expect(kid.getByText("Chưa lưu được, đang thử lại…")).toBeVisible();
  expect((await seat()).answered).toBe(0);

  // The page cannot load while offline, so saves are held back instead, and the page is reloaded with the network on.
  await kid.route("**/attempt/answers/**", (route) => route.abort());
  await phone.setOffline(false);
  await kid.reload();
  await expect(kid.locator(".take-number")).toContainText("Câu 1");
  await expect(kid.getByRole("radio").first()).toHaveAttribute("aria-checked", "true");
  expect((await seat()).answered).toBe(0);
  // Sends start again on their own once the network answers.
  await kid.unroute("**/attempt/answers/**");
  await expect.poll(async () => (await seat()).answered, { timeout: 40_000 }).toBe(1);
  await expect(kid.getByText("Đã lưu")).toBeVisible({ timeout: 40_000 });

  // The answer to the first submit is lost: the child presses again and sees the done screen; one submit on the server.
  await kid.getByRole("button", { name: "Câu sau" }).click();
  await kid.getByRole("button", { name: "Nộp bài" }).click();
  let first = true;
  await kid.route("**/attempt/submit", async (route) => {
    if (!first) return route.continue();
    first = false;
    await route.fetch();
    await route.abort();
  });
  const dialog = kid.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Nộp bài" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Chưa nộp được vì mạng");
  const submittedAt = (await seat()).submittedAt;
  expect(submittedAt).not.toBeNull();
  await dialog.getByRole("button", { name: "Nộp bài" }).click();
  await expect(kid.getByRole("heading", { name: /Em đã nộp bài/ })).toBeVisible();
  const done = await seat();
  expect([done.attemptStatus, done.submittedAt]).toEqual(["submitted", submittedAt]);
  // Nothing is left on the device for this attempt.
  expect(await kid.evaluate((t) => localStorage.getItem(`ekt.take.${t}`), token)).toBeNull();
  await phone.close();
});

test("when time runs out, the answer still waiting goes with the automatic submit", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { token, code, student, seat } = await setup(page, 1);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const kid = await phone.newPage();
  await join(kid, token, student.name, code);
  // Saves do not get through; the answer waits on the device until the clock reaches zero.
  await kid.route("**/attempt/answers/**", (route) => route.abort());
  await kid.getByRole("radio").first().click();
  await expect(kid.getByText("Chưa lưu được, đang thử lại…")).toBeVisible();
  await expect(kid.getByRole("heading", { name: /Em đã nộp bài/ })).toBeVisible({ timeout: 80_000 });
  await expect(kid.getByText("Bài được nộp tự động khi hết giờ")).toBeVisible();
  const done = await seat();
  expect([done.attemptStatus, done.answered]).toEqual(["auto_submitted", 1]);
  await phone.close();
});

test("a refused answer is dropped without reloading, and an answer refused for too many requests (429) is sent again", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { token, code, student, seat } = await setup(page, 30);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const kid = await phone.newPage();
  await join(kid, token, student.name, code);
  let reloads = 0;
  kid.on("request", (r) => r.method() === "GET" && r.url().endsWith("/attempt") && reloads++);

  // The server refuses this one answer as malformed: no reload loop, and the next answer still saves.
  await kid.route("**/attempt/answers/**", (route) => route.fulfill({ status: 400, json: { errors: { value: ["Câu trả lời không hợp lệ."] } } }), { times: 1 });
  await kid.getByRole("radio").first().click();
  await kid.waitForTimeout(3000);
  expect(reloads).toBe(0);

  // The class network is over the limit once: the answer waits as long as asked, then is saved.
  await kid.getByRole("button", { name: "Câu sau" }).click();
  await kid.route("**/attempt/answers/**", (route) => route.fulfill({ status: 429, json: { retryAfterSeconds: 1 } }), { times: 1 });
  await kid.getByRole("radio").first().click();
  await expect.poll(async () => (await seat()).answered, { timeout: 30_000 }).toBe(1);
  await expect(kid.getByText("Đã lưu")).toBeVisible();
  expect(reloads).toBe(0);

  await kid.getByRole("button", { name: "Nộp bài" }).click();
  await kid.getByRole("alertdialog").getByRole("button", { name: "Nộp bài" }).click();
  await expect(kid.getByRole("heading", { name: /Em đã nộp bài/ })).toBeVisible();
  expect((await seat()).attemptStatus).toBe("submitted");
  await phone.close();
});
