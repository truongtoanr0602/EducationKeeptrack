import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Phase 5 checks (design-system MASTER §9): Hôm nay with its to-do list, and the quick search, pass axe, keep 44px
// targets and never scroll sideways at 375, 768, 1024 and 1440px.

async function axe(page: Page, selector: string) {
  const result = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    ),
  ).toEqual([]);
}

async function smallTargets(scope: Locator) {
  return scope.evaluate((root) =>
    [...root.querySelectorAll("button, a[href], input, select, summary")]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.height < 44;
      })
      .map(
        (el) =>
          `${el.tagName} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`,
      ),
  );
}

test("Hôm nay and the quick search pass axe, 44px targets and fit every width", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const todo = page.getByRole("region", { name: "Việc cần làm" });
  await expect(todo).toBeVisible();

  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `fits at ${width}px`,
    ).toBeTruthy();
    expect(await smallTargets(todo), `to-do targets at ${width}px`).toEqual([]);
    expect(
      await smallTargets(page.locator("header.topbar")),
      `top bar targets at ${width}px`,
    ).toEqual([]);

    await page.getByRole("button", { name: "Tìm nhanh học sinh hoặc lớp" }).click();
    const search = page.getByRole("dialog", { name: "Tìm nhanh" });
    await search.getByRole("searchbox").fill("a");
    await expect(search.getByText(/kết quả|Không tìm thấy/)).toBeVisible();
    expect(await smallTargets(search.locator("form.quick-search")), `results at ${width}px`).toEqual([]);
    if (width === 375 || width === 1440) await axe(page, "[role=dialog]");
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    if (width === 375 || width === 1440) await axe(page, "main");
  }
});
