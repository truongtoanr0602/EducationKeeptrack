import { test, expect } from "@playwright/test";

// Production serves the app with "style-src 'self'" (ui/nginx.conf), so the <style> tag sonner injects at runtime is
// blocked there. Its layout rules must come from the bundled CSS instead, or the toast list sits in the page flow and
// pushes the screen down. The dev server has no such policy, so this test removes sonner's own injected tag (Vite's
// tags carry data-vite-dev-id) to reproduce what the browser does in production.

const vietnamToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

test("a toast floats over the page and does not push it down, even without sonner's injected styles", async ({ page }) => {
  await page.addInitScript(() => {
    const strip = () =>
      document.querySelectorAll("style:not([data-vite-dev-id])").forEach((s) => {
        if (s.textContent?.includes("[data-sonner-toaster]")) s.remove();
      });
    new MutationObserver(strip).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeVisible();

  async function write(path: string, data: unknown) {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.post(`/api${path}`, { data, headers: { "X-CSRF-TOKEN": csrf.token } });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  }
  const name = `Toast ${Date.now()}`;
  const classroom = await write("/classes", { name, subject: "Toán" });
  const student = await write("/students", { name: `An ${name}` });
  await write(`/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2020-01-01" });
  await write(`/classes/${classroom.id}/sessions`, { date: vietnamToday(), startTime: "18:00:00", endTime: "19:00:00", kind: "regular" });

  await page.reload();
  const heading = page.getByRole("heading", { name: "Hôm nay" }).first();
  await expect(heading).toBeVisible();
  const card = page.getByRole("list", { name: "Buổi học trong ngày" }).getByRole("listitem").filter({ hasText: name }).first();
  await card.getByRole("button", { expanded: false }).first().click();
  const before = (await heading.boundingBox())!.y;
  await card.getByRole("button", { name: "Lưu điểm danh" }).click();
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: `Đã lưu điểm danh ${name}` });
  await expect(toast).toBeVisible();

  expect(await page.locator("[data-sonner-toaster]").first().evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  expect((await heading.boundingBox())!.y).toBe(before);
  // Near the top of the screen, inside it.
  const box = (await toast.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeLessThan(200);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
});
