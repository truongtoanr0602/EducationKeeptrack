import { test, expect } from "@playwright/test";
import { fold, matches } from "../src/text-search";

test.describe("quick search", () => {
  test("folding: no marks, đ as d, every word must match", () => {
    expect(fold("Nguyễn Đức Anh")).toBe("nguyen duc anh");
    expect(matches("nguyen duc", "Nguyễn Đức Anh")).toBe(true);
    expect(matches("đức", "Nguyen Duc")).toBe(true);
    expect(matches("anh toan", "Nguyễn Đức Anh", "Toán 9A")).toBe(true);
    expect(matches("anh ly", "Nguyễn Đức Anh", "Toán 9A")).toBe(false);
    expect(matches("   ", "An")).toBe(false);
  });

  test("Ctrl+K finds a student typed without diacritics and opens them", async ({ page }, testInfo) => {
    await page.goto("/");
    await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
    const tag = `${Date.now()}`.slice(-7);
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const made = await page.request.post("/api/students", {
      data: { name: `Nguyễn Đức Tìm ${tag}` },
      headers: { "X-CSRF-TOKEN": csrf.token },
    });
    expect(made.ok()).toBeTruthy();

    // The keyboard shortcut on a desktop; the top-bar button on a phone.
    if (testInfo.project.name === "desktop") await page.keyboard.press("Control+k");
    else await page.getByRole("button", { name: "Tìm nhanh học sinh hoặc lớp" }).click();
    const dialog = page.getByRole("dialog", { name: "Tìm nhanh" });
    const box = dialog.getByRole("searchbox");
    await expect(box).toBeFocused();
    await box.fill(`nguyen duc tim ${tag}`);
    await expect(dialog.getByText("1 kết quả")).toBeVisible();
    await dialog.getByRole("link", { name: new RegExp(`Nguyễn Đức Tìm ${tag}`) }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/#\/students\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { name: `Nguyễn Đức Tìm ${tag}` })).toBeVisible();
  });
});
