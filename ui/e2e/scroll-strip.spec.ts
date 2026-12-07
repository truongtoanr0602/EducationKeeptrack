import { test, expect, type Locator } from "@playwright/test";

// On a phone the class sections and the learning sub-tabs scroll sideways. The current tab is kept in view, and an
// edge that hides more tabs is marked so the CSS can fade it.

async function fullyInside(tab: Locator, strip: Locator) {
  const t = (await tab.boundingBox())!;
  const s = (await strip.boundingBox())!;
  return t.x >= s.x - 1 && t.x + t.width <= s.x + s.width + 1;
}

test("the current tab is in view and hidden tabs are hinted at", async ({
  page,
}) => {
  test.skip(
    page.viewportSize()!.width > 700,
    "the strips only scroll on a phone",
  );
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const created = await page.request.post("/api/classes", {
    data: { name: `Dải tab ${Date.now()}`, subject: "Toán" },
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  expect(created.ok()).toBeTruthy();
  const id = (await created.json()).id as string;

  // Học tập is the fourth of five sections: before, it sat past the right edge of a 390px screen.
  await page.goto(`/#/classes/${id}/learning/program/competency`);
  await page.reload();
  const sections = page.locator(".section-tabs");
  const learning = sections.locator('[aria-current="page"]');
  await expect(learning).toHaveText(/Học tập/);
  await expect.poll(() => fullyInside(learning, sections)).toBe(true);
  await expect(sections).toHaveAttribute("data-more-start", "");

  // The last sub-tab is current: it is in view and the strip hints at the tabs before it.
  const subTabs = page.getByRole("navigation", {
    name: "Mục chương trình và kiểm tra",
  });
  const strip = subTabs.locator(".scroll-strip");
  const current = strip.locator('[aria-current="page"]');
  await expect(current).toHaveText("Hồ sơ năng lực");
  await expect.poll(() => fullyInside(current, strip)).toBe(true);
  await expect(strip).toHaveAttribute("data-more-start", "");
  await expect(strip).not.toHaveAttribute("data-more-end", "");

  // Scrolling back to the start moves the hint to the other edge.
  await strip.evaluate((e) => (e.scrollLeft = 0));
  await expect(strip).toHaveAttribute("data-more-end", "");
  await expect(strip).not.toHaveAttribute("data-more-start", "");
});
