import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Phase 6 checks (design-system MASTER §9) for the screens outside the daily flow: sign-in, sign-up, forgotten
// password, Báo cáo (all classes and one class) and Tài khoản. Each passes axe, keeps 44px targets and never scrolls
// sideways at 375, 768, 1024 and 1440px.

async function check(page: Page, label: string) {
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${label} fits at ${width}px`,
    ).toBeTruthy();
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("main button, main a[href], main input, main select, main summary")]
        .filter((el) => {
          const box = el.getBoundingClientRect();
          const type = (el as HTMLInputElement).type;
          return box.width > 0 && box.height > 0 && box.height < 44 && type !== "checkbox" && type !== "radio";
        })
        .map((el) => `${el.tagName} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}"`),
    );
    expect(small, `${label} targets at ${width}px`).toEqual([]);
    if (width === 375 || width === 1440) {
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        `${label} axe at ${width}px`,
      ).toEqual([]);
    }
  }
}

test("sign-in, Báo cáo and Tài khoản pass axe, 44px targets and fit every width", async ({ page }, info) => {
  // The checks walk all four widths themselves; one project is enough.
  test.skip(info.project.name !== "desktop");
  test.setTimeout(240_000);
  await page.goto("/");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await check(page, "Đăng nhập");
  await page.getByRole("button", { name: "Đăng ký tài khoản giáo viên" }).click();
  await check(page, "Đăng ký");
  await page.goto("/");
  await page.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await check(page, "Quên mật khẩu");

  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const classes: { id: string }[] = await (await page.request.get("/api/classes")).json();

  await page.evaluate(() => (window.location.hash = "#/reports"));
  await expect(page.getByRole("heading", { name: "Báo cáo PDF gửi phụ huynh" })).toBeVisible();
  await check(page, "Báo cáo");
  await page.evaluate((id) => (window.location.hash = `#/reports/classes/${id}`), classes[0].id);
  await page.waitForLoadState("networkidle");
  await check(page, "Báo cáo lớp");
  await page.evaluate(() => (window.location.hash = "#/account"));
  await page.waitForLoadState("networkidle");
  await check(page, "Tài khoản");
});
