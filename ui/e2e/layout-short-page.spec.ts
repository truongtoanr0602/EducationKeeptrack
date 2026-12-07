import { test, expect } from "@playwright/test";

// A page shorter than the window used to be centred vertically, so its heading sat a hundred pixels or more
// lower than on a long page and jumped when switching tabs.
test("the heading of a short page stays at the top, where it is on a long page", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const created = await page.request.post("/api/classes", {
    data: { name: `Trang ngắn ${Date.now()}`, subject: "Toán" },
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  expect(created.ok()).toBeTruthy();
  const classroom = await created.json();

  // A new class has no assessments: the page is much shorter than the window.
  await page.goto(`/#/classes/${classroom.id}/learning/assessments`);
  await page.reload();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  const viewport = page.viewportSize()!.height;
  expect(height).toBeLessThanOrEqual(viewport + 400);
  const top = (await heading.boundingBox())!.y;
  // Top bar plus the page padding and the eyebrow line; vertical centring added 100px or more on top of that.
  expect(top).toBeLessThan(200);
});
