import { test, expect, type Page } from "@playwright/test";

// A popup with typed input asks before the tab is closed or reloaded; an untouched popup does not.

async function openStudentForm(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.post("/api/classes", {
    data: { name: `Nhập dở ${Date.now()}`, subject: "Toán" },
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  expect(response.ok()).toBeTruthy();
  const id = (await response.json()).id as string;
  await page.evaluate(
    (c) => (window.location.hash = `#/classes/${c}/students`),
    id,
  );
  await page
    .getByRole("button", { name: "Thêm học sinh mới", exact: true })
    .click();
  return page.getByRole("dialog");
}

test("closing the tab with typed input in a popup asks first", async ({
  page,
}) => {
  const dialog = await openStudentForm(page);
  await dialog
    .getByLabel("Tên học sinh", { exact: true })
    .fill("Bé đang nhập dở");
  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const prompt = await asked;
  expect(prompt.type()).toBe("beforeunload");
  await prompt.accept();
});

test("an untouched popup lets the tab close without asking", async ({
  page,
}) => {
  await openStudentForm(page);
  let asked = false;
  page.on("dialog", (d) => {
    asked = true;
    void d.accept();
  });
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => page.isClosed()).toBe(true);
  expect(asked).toBe(false);
});
