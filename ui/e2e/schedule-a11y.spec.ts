import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The phase checks for the schedule editor (design-system MASTER §8, §10): axe clean, 44px targets, no sideways
// scrolling at 375, 768, 1024 and 1440px; the calendar beside the form from 1024px and in a bottom strip below.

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

test("the schedule editor passes axe, 44px targets and fits every width, with the calendar in reach", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const made = await (
    await page.request.post("/api/classes", {
      data: { name: `Lịch a11y ${Date.now()}`, subject: "Toán" },
      headers: { "X-CSRF-TOKEN": csrf.token },
    })
  ).json();
  await page.evaluate((id) => (window.location.hash = `#/classes/${id}/sessions`), made.id);
  await page
    .getByRole("region", { name: "Lịch và điểm danh" })
    .getByRole("button", { name: "Thiết lập lịch tuần" })
    .click();
  const dialog = page.getByRole("dialog");
  for (const day of ["Thứ Hai", "Thứ Năm"])
    await dialog
      .getByRole("group", { name: day, exact: true })
      .getByRole("button", { name: day, exact: true })
      .click();
  const aside = dialog.getByRole("complementary", { name: "Lịch tuần" });
  const peek = aside.getByRole("button", { name: /lịch tuần/ });

  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `fits at ${width}px`,
    ).toBeTruthy();
    expect(await smallTargets(dialog.locator(".schedule-main")), `targets at ${width}px`).toEqual([]);
    if (width >= 1024) {
      // Beside the form, and on screen without scrolling the form.
      await expect(peek).toBeHidden();
      const form = (await dialog.locator(".schedule-main").boundingBox())!;
      const side = (await aside.boundingBox())!;
      expect(side.x, "calendar is to the right of the form").toBeGreaterThan(form.x + form.width - 1);
      await expect(dialog.locator(".week-calendar")).toBeInViewport();
    } else {
      // A strip summarising the week; it opens the calendar in place.
      await expect(peek).toBeVisible();
      await expect(peek).toContainText("2 buổi/tuần");
      expect(await smallTargets(aside), `strip at ${width}px`).toEqual([]);
      await peek.click();
      await expect(dialog.locator(".week-calendar")).toBeVisible();
      await peek.click();
    }
    if (width === 375 || width === 1440) await axe(page, "[role=dialog]");
  }
});
