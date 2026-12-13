import { test, expect } from "@playwright/test";

// On a phone every popup is a vaul bottom sheet. vaul injects its stylesheet as a <style> tag at runtime, which the
// production policy "style-src 'self'" (ui/nginx.conf) blocks: without it the sheet does not slide in and a drag on it
// scrolls the page instead of moving the sheet. Its rules ship in the bundle (src/vaul.css). The dev server has no
// such policy, so this test removes vaul's own injected tag (Vite's tags carry data-vite-dev-id), as production does.

test("a phone's bottom sheet keeps its slide and drag styles without vaul's injected stylesheet", async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 768, "Bottom sheets are the phone presentation; a wide screen uses a dialog.");
  await page.addInitScript(() => {
    const strip = () =>
      document.querySelectorAll("style:not([data-vite-dev-id])").forEach((s) => {
        if (s.textContent?.includes("[data-vaul-drawer]")) s.remove();
      });
    new MutationObserver(strip).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Tìm học sinh, lớp" }).click();
  const sheet = page.locator("[data-vaul-drawer]");
  await expect(sheet).toBeVisible();
  const style = await sheet.evaluate((el) => {
    const s = getComputedStyle(el);
    return { touchAction: s.touchAction, animation: s.animationName };
  });
  expect(style.touchAction).toBe("none");
  expect(style.animation).toBe("slideFromBottom");
});
