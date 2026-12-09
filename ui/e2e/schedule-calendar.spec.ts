import { test, expect, type Page } from "@playwright/test";

// The weekly schedule editor (#53). Every test works on its own class, so they are independent.

async function login(page: Page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
}

async function write(page: Page, path: string, data: unknown, method = "POST") {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.fetch(`/api${path}`, {
    method,
    data,
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

async function newClass(page: Page) {
  const made = await write(page, "/classes", {
    name: `Lịch tuần ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    subject: "Toán",
  });
  return made.id as string;
}

async function openEditor(page: Page, classId: string) {
  await page.evaluate(
    (id) => (window.location.hash = `#/classes/${id}/sessions`),
    classId,
  );
  // Setting up the week is in the Lịch tab\'s "⋯" menu.
  const workspace = page.getByRole("region", { name: "Lịch và điểm danh" });
  await workspace.locator('summary[aria-label="Lịch tuần và tạo buổi"]').click();
  await workspace.getByRole("button", { name: "Thiết lập lịch tuần" }).click();
}

// One row per weekday: ticking the day adds it at the default time; its times are edited in the row.
const row = (page: Page, day: string) =>
  page.getByRole("group", { name: day, exact: true });
const toggle = (page: Page, day: string) =>
  row(page, day).getByRole("button", { name: day, exact: true }).click();
const aside = (page: Page) =>
  page.getByRole("complementary", { name: "Lịch tuần" });
async function setTimes(page: Page, day: string, start: string, end: string, n = 0) {
  const suffix = n === 0 ? "" : ` (${n + 1})`;
  await row(page, day).getByLabel(`Bắt đầu${suffix}`, { exact: true }).fill(start);
  await row(page, day).getByLabel(`Kết thúc${suffix}`, { exact: true }).fill(end);
}
// Below 1024px the calendar sits in a strip that opens in place; from 1024px it is always beside the form.
async function showCalendar(page: Page) {
  const peek = aside(page).getByRole("button", { name: /lịch tuần/ });
  if ((await peek.isVisible()) && (await peek.getAttribute("aria-expanded")) === "false")
    await peek.click();
}
const save = (page: Page) =>
  page.getByRole("button", { name: "Lưu lịch tuần", exact: true }).click();
const saved = (page: Page) =>
  page.getByRole("list", { name: "Lịch tuần đã lưu" });

test.describe("weekly schedule editor", () => {
  test("T2-T4-T6 at 18:00 for 90 minutes: three taps after the time, shown in the rows, the calendar and the month", async ({
    page,
  }) => {
    await login(page);
    await openEditor(page, await newClass(page));
    await page
      .getByRole("group", { name: "Giờ bắt đầu thường dùng" })
      .getByRole("button", { name: "18:00" })
      .click();
    await page.getByRole("button", { name: "90 phút" }).click();
    for (const day of ["Thứ Hai", "Thứ Tư", "Thứ Sáu"]) await toggle(page, day);

    for (const day of ["Thứ Hai", "Thứ Tư", "Thứ Sáu"]) {
      await expect(row(page, day).getByLabel("Bắt đầu", { exact: true })).toHaveValue("18:00");
      await expect(row(page, day).getByLabel("Kết thúc", { exact: true })).toHaveValue("19:30");
    }
    await expect(aside(page)).toContainText("3 buổi/tuần · T2 18:00–19:30, T4 18:00–19:30, T6 18:00–19:30");
    await showCalendar(page);
    await expect(page.locator(".week-block[data-slot]")).toHaveCount(3);
    // Five weeks always contain exactly five of each weekday.
    await expect(page.locator(".month-preview td[data-sessions]")).toHaveCount(15);
  });

  test("two slots of one day that overlap are flagged on the row and block saving; adjacent ones are fine", async ({
    page,
  }) => {
    await login(page);
    await openEditor(page, await newClass(page));
    await toggle(page, "Thứ Hai");
    // A second time on the same day starts where the first ends.
    await row(page, "Thứ Hai").getByRole("button", { name: "Thêm giờ Thứ Hai" }).click();
    await expect(row(page, "Thứ Hai").getByLabel("Bắt đầu (2)", { exact: true })).toHaveValue("19:30");
    await expect(row(page, "Thứ Hai").getByRole("alert")).toHaveCount(0);

    await setTimes(page, "Thứ Hai", "19:00", "20:00", 1);
    await expect(row(page, "Thứ Hai").getByRole("alert").first()).toContainText("Trùng giờ với Thứ Hai");
    await save(page);
    await expect(page.getByRole("alert").last()).toContainText("báo lỗi");

    await setTimes(page, "Thứ Hai", "19:30", "20:30", 1);
    await expect(row(page, "Thứ Hai").getByRole("alert")).toHaveCount(0);
    await save(page);
    await expect(saved(page).getByRole("listitem")).toHaveCount(2);
  });

  test("turning a day off updates the calendar and the preview", async ({ page }) => {
    await login(page);
    await openEditor(page, await newClass(page));
    await toggle(page, "Thứ Hai");
    await toggle(page, "Thứ Tư");
    await showCalendar(page);
    await expect(page.locator(".month-preview td[data-sessions]")).toHaveCount(10);
    await toggle(page, "Thứ Hai");
    await expect(row(page, "Thứ Hai").getByRole("button", { name: "Thứ Hai", exact: true })).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".week-block[data-slot]")).toHaveCount(1);
    await expect(page.locator(".month-preview td[data-sessions]")).toHaveCount(5);
  });

  test("a row's times change in place, and tapping a block on the calendar moves to its row", async ({
    page,
  }) => {
    await login(page);
    await openEditor(page, await newClass(page));
    await toggle(page, "Thứ Hai");
    await row(page, "Thứ Hai").getByLabel("Kết thúc", { exact: true }).fill("20:00");
    await expect(aside(page)).toContainText("T2 18:00–20:00");
    // Moving the start keeps the length.
    await row(page, "Thứ Hai").getByLabel("Bắt đầu", { exact: true }).fill("18:30");
    await expect(row(page, "Thứ Hai").getByLabel("Kết thúc", { exact: true })).toHaveValue("20:30");

    await showCalendar(page);
    await page.locator(".week-block[data-slot='0']").click();
    await expect(row(page, "Thứ Hai").getByLabel("Bắt đầu", { exact: true })).toBeFocused();
  });

  test("a stored slot with odd times is shown as saved and keeps its times when saved again", async ({
    page,
  }) => {
    await login(page);
    const id = await newClass(page);
    await write(
      page,
      `/classes/${id}/schedule`,
      {
        version: 0,
        effectiveFrom: "2026-10-01",
        slots: [{ dayOfWeek: 1, startTime: "18:10:00", endTime: "18:55:00" }],
      },
      "PUT",
    );
    await openEditor(page, id);
    await expect(row(page, "Thứ Hai").getByLabel("Bắt đầu", { exact: true })).toHaveValue("18:10");
    await expect(row(page, "Thứ Hai").getByLabel("Kết thúc", { exact: true })).toHaveValue("18:55");
    await save(page);
    await expect(
      saved(page).getByText("Thứ Hai · 18:10–18:55", { exact: true }),
    ).toBeVisible();
  });

  test("a day with two stored slots keeps both, and turning it off can be undone", async ({
    page,
  }) => {
    await login(page);
    const id = await newClass(page);
    await write(
      page,
      `/classes/${id}/schedule`,
      {
        version: 0,
        effectiveFrom: "2026-10-01",
        slots: [
          { dayOfWeek: 1, startTime: "08:00:00", endTime: "09:30:00" },
          { dayOfWeek: 1, startTime: "18:00:00", endTime: "19:30:00" },
        ],
      },
      "PUT",
    );
    await openEditor(page, id);
    await expect(row(page, "Thứ Hai").getByLabel("Bắt đầu (2)", { exact: true })).toHaveValue("18:00");
    await toggle(page, "Thứ Hai");
    await expect(row(page, "Thứ Hai").getByRole("status")).toContainText("Đã bỏ 2 khung giờ");
    await row(page, "Thứ Hai").getByRole("button", { name: "Hoàn tác" }).click();
    await expect(row(page, "Thứ Hai").getByLabel("Bắt đầu", { exact: true })).toHaveValue("08:00");
    await expect(row(page, "Thứ Hai").getByLabel("Bắt đầu (2)", { exact: true })).toHaveValue("18:00");
    await save(page);
    await expect(saved(page).getByRole("listitem")).toHaveCount(2);
  });

  test("a day turned off by mistake comes back with its own times", async ({ page }) => {
    await login(page);
    await openEditor(page, await newClass(page));
    await toggle(page, "Thứ Hai");
    await row(page, "Thứ Hai").getByLabel("Kết thúc", { exact: true }).fill("20:15");
    await toggle(page, "Thứ Hai");
    await expect(row(page, "Thứ Hai").getByRole("status")).toContainText("Đã bỏ Thứ Hai (T2 18:00–20:15)");
    await row(page, "Thứ Hai").getByRole("button", { name: "Hoàn tác" }).click();
    await expect(row(page, "Thứ Hai").getByLabel("Kết thúc", { exact: true })).toHaveValue("20:15");
  });

  test("Escape inside the open week strip closes only the strip (phones)", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "the strip is the phone layout");
    await login(page);
    await openEditor(page, await newClass(page));
    await toggle(page, "Thứ Hai");
    const peek = aside(page).getByRole("button", { name: /lịch tuần/ });
    await peek.click();
    await expect(peek).toHaveAttribute("aria-expanded", "true");
    await peek.press("Escape");
    await expect(peek).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("removing every slot and saving stops the weekly schedule", async ({
    page,
  }) => {
    await login(page);
    const id = await newClass(page);
    await write(
      page,
      `/classes/${id}/schedule`,
      {
        version: 0,
        effectiveFrom: "2026-10-01",
        slots: [{ dayOfWeek: 2, startTime: "17:00:00", endTime: "18:00:00" }],
      },
      "PUT",
    );
    await openEditor(page, id);
    await toggle(page, "Thứ Ba");
    await expect(page.getByText("Chưa có khung giờ nào")).toBeVisible();
    await save(page);
    await expect(
      page.locator('summary[aria-label="Lịch tuần và tạo buổi"]'),
    ).toBeEnabled();
    await expect(saved(page).getByRole("listitem")).toHaveCount(0);
  });

  test("an evening class is visible in the grid without scrolling it", async ({
    page,
  }) => {
    await login(page);
    await openEditor(page, await newClass(page));
    await toggle(page, "Thứ Hai");
    await toggle(page, "Thứ Ba");
    await setTimes(page, "Thứ Ba", "21:00", "22:00");
    await showCalendar(page);
    const hidden = await page
      .locator(".week-block[data-slot]")
      .evaluateAll((blocks) => {
        const frame = document
          .querySelector(".week-calendar")!
          .getBoundingClientRect();
        return blocks.filter((block) => {
          const box = block.getBoundingClientRect();
          return box.top < frame.top || box.bottom > frame.bottom + 1;
        }).length;
      });
    expect(hidden).toBe(0);
  });

  test("dragging on a day column draws a slot (desktop pointer only)", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "needs a mouse pointer");
    await login(page);
    await openEditor(page, await newClass(page));
    const column = page.locator(".week-col[data-day='1']");
    // Put the grid at the top of the viewport so the whole 18:00-19:30 stretch is on screen.
    await page.locator(".week-calendar").evaluate((el) => {
      el.scrollTop = 0;
      el.scrollIntoView({ block: "start" });
    });
    const box = (await column.boundingBox())!;
    // The grid is 22px an hour from its first hour label (06:00 by default; other classes' earlier slots widen it).
    const firstHour = Number(
      await page.locator(".week-hours span").first().textContent(),
    );
    const at = (hour: number) => (hour - firstHour) * 22;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + at(18));
    await page.mouse.down();
    await page.mouse.move(x, box.y + at(18) + 16, { steps: 4 });
    await page.mouse.move(x, box.y + at(19.5), { steps: 4 });
    await page.mouse.up();
    await expect(aside(page)).toContainText("T2 18:00–19:30");
  });
});
