import { test, expect } from "@playwright/test";

const vietnamToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(
    new Date(),
  );

test("teacher opens today's sessions, flips only the absent student, saves and undoes", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();

  async function write(path: string, data: unknown, method = "POST") {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.fetch(`/api${path}`, {
      method,
      data,
      headers: { "X-CSRF-TOKEN": csrf.token },
    });
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  const name = `Hôm nay ${Date.now()}`;
  const classroom = await write("/classes", { name, subject: "Toán" });
  for (const student of ["An hôm nay", "Bình hôm nay", "Chi hôm nay"]) {
    const created = await write("/students", { name: student });
    await write(`/classes/${classroom.id}/enrollments`, {
      studentId: created.id,
      startDate: "2020-01-01",
    });
  }
  await write(`/classes/${classroom.id}/sessions`, {
    date: vietnamToday(),
    startTime: "18:00:00",
    endTime: "19:00:00",
    kind: "regular",
  });

  await page.reload();
  const card = page.getByRole("list", { name: "Buổi học trong ngày" }).getByRole("listitem").filter({ hasText: name }).first();
  await expect(card).toContainText("0/3 đã điểm danh");
  await card.getByRole("button", { expanded: false }).first().click();

  // Everyone defaults to present; one tap marks the exception.
  const board = card.getByRole("list", { name: `Điểm danh ${name}` });
  await expect(board.getByRole("button", { name: /có mặt/i })).toHaveCount(3);
  await board.getByRole("button", { name: /Bình hôm nay/ }).click();
  await card.getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(card.getByRole("status")).toContainText("Đã lưu điểm danh (3");
  // The same save is announced by a toast with Hoàn tác (MASTER §6); the card keeps its own button for later.
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: `Đã lưu điểm danh ${name}` }),
  ).toContainText("Hoàn tác");
  await expect(card).toContainText("3/3 đã điểm danh");

  await page.reload();
  const reloaded = page.getByRole("list", { name: "Buổi học trong ngày" }).getByRole("listitem").filter({ hasText: name }).first();
  await expect(reloaded).toContainText("Đã diễn ra");
  await expect(reloaded).toContainText("3/3 đã điểm danh");

  await reloaded.getByRole("button", { expanded: false }).first().click();
  await expect(
    reloaded.getByRole("button", { name: /Bình hôm nay: Vắng/ }),
  ).toBeVisible();
  await reloaded.getByRole("button", { name: /Bình hôm nay/ }).click();
  await reloaded.getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(reloaded.getByRole("status")).toContainText("Đã lưu điểm danh (1");
  // Undo from the toast: the card shows the old marks again and cannot undo a second time.
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: `Đã lưu điểm danh ${name}` })
    .last()
    .getByRole("button", { name: "Hoàn tác" })
    .click();
  await expect(reloaded.getByRole("status")).toContainText("Đã hoàn tác");
  await expect(reloaded.getByRole("button", { name: "Hoàn tác" })).toHaveCount(0);
  await expect(
    reloaded.getByRole("button", { name: /Bình hôm nay: Vắng/ }),
  ).toBeVisible();
});

test("on a phone the first session's Điểm danh is on the first screen, above the bottom tabs, with one create button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();

  // Make sure there is a session today, whatever the demo account already has.
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const post = async (path: string, data: unknown) =>
    (await page.request.post(`/api${path}`, { data, headers: { "X-CSRF-TOKEN": csrf.token } })).json();
  const classroom = await post("/classes", { name: `Điện thoại ${Date.now()}`, subject: "Toán" });
  const student = await post("/students", { name: "An điện thoại" });
  await post(`/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2020-01-01" });
  await post(`/classes/${classroom.id}/sessions`, { date: vietnamToday(), startTime: "06:00:00", endTime: "06:30:00", kind: "regular" });
  await page.reload();

  const cta = page.getByRole("list", { name: "Buổi học trong ngày" }).locator(".today-cta").first();
  await expect(cta).toBeVisible();
  const ctaBox = (await cta.boundingBox())!;
  const navBox = (await page.getByRole("navigation", { name: "Điều hướng nhanh" }).boundingBox())!;
  expect(ctaBox.y + ctaBox.height).toBeLessThanOrEqual(navBox.y);
  // No floating "+" covering the list or the save button; the top bar has the only create button.
  await expect(page.locator(".quick-fab")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tạo nhanh" })).toHaveCount(1);
});
