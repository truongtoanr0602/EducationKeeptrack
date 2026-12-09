import { test, expect, type Page } from "@playwright/test";

// Popup form drafts (MASTER §8): typed input comes back after a reload; "Bỏ nháp", "Hủy" and saving drop it.

async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
}

test("a half-typed new student survives a reload, and Bỏ nháp or Hủy drop it", async ({ page }) => {
  await login(page);
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const made = await (
    await page.request.post("/api/classes", {
      data: { name: `Nháp ${Date.now()}`, subject: "Toán" },
      headers: { "X-CSRF-TOKEN": csrf.token },
    })
  ).json();
  await page.evaluate((id) => (window.location.hash = `#/classes/${id}/students`), made.id);
  const open = () =>
    page.getByRole("button", { name: "Thêm học sinh mới", exact: true }).click();
  const dialog = page.getByRole("dialog");

  await open();
  await dialog.getByLabel("Tên học sinh", { exact: true }).fill("Trần Nháp");
  await dialog.getByLabel("Điện thoại liên hệ", { exact: true }).fill("0901234567");
  // Typed input asks before a reload; accept it, as a teacher whose phone reloaded the tab would have lost it.
  page.once("dialog", (d) => void d.accept());
  await page.reload();

  await open();
  await expect(dialog.getByRole("status").filter({ hasText: "Đã khôi phục bản nháp" })).toBeVisible();
  await expect(dialog.getByLabel("Tên học sinh", { exact: true })).toHaveValue("Trần Nháp");
  await expect(dialog.getByLabel("Điện thoại liên hệ", { exact: true })).toHaveValue("0901234567");

  await dialog.getByRole("button", { name: "Bỏ nháp" }).click();
  await expect(dialog.getByLabel("Tên học sinh", { exact: true })).toHaveValue("");

  // Hủy: the input is not wanted, so nothing comes back.
  await dialog.getByLabel("Tên học sinh", { exact: true }).fill("Không giữ");
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await open();
  await expect(dialog.getByLabel("Tên học sinh", { exact: true })).toHaveValue("");
  await expect(dialog.getByText("Đã khôi phục bản nháp")).toHaveCount(0);
});
