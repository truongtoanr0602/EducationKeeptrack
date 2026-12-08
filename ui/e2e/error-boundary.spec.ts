import { test, expect } from "@playwright/test";

// A screen whose code cannot be downloaded (flaky network, or a deploy replaced the files) used to leave a blank
// page. The boundary keeps a message and a way to reload.
test("a screen that fails to download shows a message and a reload button, not a blank page", async ({
  page,
}) => {
  // The dev server serves each lazy screen as its own module, the built app as its own chunk. The app warms the
  // Hóa đơn screen right after sign-in, so the download is blocked before signing in.
  const billingCode = /\/(src\/Billing\.tsx|assets\/Billing-[^/]+\.js)/;
  await page.route(billingCode, (route) => route.abort("failed"));
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();

  await page.evaluate(() => (window.location.hash = "#/billing"));
  await expect(
    page.getByRole("heading", { name: "Không mở được màn hình này" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(
    "Không tải được một phần của trang",
  );

  await page.unroute(billingCode);
  await page.getByRole("button", { name: "Tải lại trang" }).click();
  await expect(page.getByRole("heading", { name: "Học phí", exact: true })).toBeVisible();
});
