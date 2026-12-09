import { test, expect, type Page, type Locator } from "@playwright/test";
import { pickMonth } from "./helpers";
import AxeBuilder from "@axe-core/playwright";

// The phase checks for Học phí (design-system MASTER §10): no axe violations, touch targets of at least 44px and no
// sideways scrolling at 375, 768, 1024 and 1440px, on the list, the receipt review step and the payment sheet.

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
    [...root.querySelectorAll("button, a[href], input[type=radio] + span, summary")]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.height < 44;
      })
      .map((el) => `${el.tagName} "${(el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`),
  );
}

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("Học phí, the receipt review and the payment sheet pass axe, 44px targets and fit every width", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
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
  const stamp = Date.now();
  const studentName = `Bình kiểm tra ${stamp}`;
  const classroom = await write("/classes", { name: `A11y ${stamp}`, subject: "Toán" });
  const student = await write("/students", { name: studentName });
  await write(`/classes/${classroom.id}/enrollments`, {
    studentId: student.id,
    startDate: "2026-10-01",
  });
  // A large debt: the three totals must still fit side by side on a phone.
  await write(`/billing/classes/${classroom.id}/rates`, {
    effectiveFrom: "2026-10-01",
    unitPriceVnd: "78570000",
    version: 0,
  });
  const session = await write(`/classes/${classroom.id}/sessions`, {
    date: "2026-10-02",
    startTime: "18:00:00",
    endTime: "19:00:00",
    kind: "regular",
  });
  await write(`/classes/${classroom.id}/sessions/${session.id}`, { status: "held", version: 1 }, "PUT");
  await write(
    `/classes/${classroom.id}/sessions/${session.id}/attendance/${student.id}`,
    { status: "present", version: 0 },
    "PUT",
  );
  const payments = `/api/billing/classes/${classroom.id}/payments?month=2026-10`;
  await expect
    .poll(async () => (await (await page.request.get(payments)).json()).status)
    .toBe("ready");
  const { version } = await (await page.request.get(payments)).json();
  await write(`/billing/classes/${classroom.id}/payments`, {
    studentId: student.id,
    amountVnd: "1500000",
    receivedOn: "2026-10-05",
    method: "transfer",
    note: "Chuyển khoản đợt một",
    idempotencyKey: crypto.randomUUID(),
    version,
  });

  await page.evaluate(() => (window.location.hash = "#/billing"));
  await page.reload();
  await pickMonth(page, "Tháng", "2026-10");
  await page.getByRole("combobox", { name: /^Lớp/ }).selectOption(classroom.id);
  const row = page
    .getByRole("list", { name: "Học sinh còn nợ" })
    .getByRole("listitem")
    .filter({ hasText: studentName });
  await expect(row).toBeVisible();

  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await noSideScroll(page), `list fits at ${width}px`).toBeTruthy();
    expect(await smallTargets(row), `list targets at ${width}px`).toEqual([]);

    await row.getByRole("button", { name: `Thu tiền ${studentName}` }).click();
    const receive = page.getByRole("dialog", { name: /^Nhận tiền học phí/ });
    await receive.getByLabel("Số tiền nhận (đồng)").fill("200000");
    expect(await smallTargets(receive), `form targets at ${width}px`).toEqual([]);
    await receive.getByRole("button", { name: "Ghi nhận tiền", exact: true }).click();
    await expect(receive.getByRole("button", { name: "Xác nhận ghi nhận" })).toBeVisible();
    expect(await smallTargets(receive), `review targets at ${width}px`).toEqual([]);
    if (width === 375 || width === 1440) await axe(page, "[role=dialog]");
    await receive.getByRole("button", { name: "Sửa lại" }).click();
    await page.keyboard.press("Escape");
    await expect(receive).toHaveCount(0);

    await row.locator(`summary[aria-label="Thêm cho ${studentName}"]`).click();
    await row.getByRole("button", { name: "Các lần thu" }).click();
    // The sheet keeps one dialog and retitles it per step.
    const sheet = page.getByRole("dialog");
    await expect(sheet).toHaveAccessibleName(`Học phí: ${studentName}`);
    await expect(sheet.getByRole("list", { name: "Các lần thu tiền" })).toBeVisible();
    expect(await noSideScroll(page), `sheet fits at ${width}px`).toBeTruthy();
    const totals = sheet.getByRole("group", { name: "Tóm tắt học phí" });
    expect(
      await totals.evaluate((el) => el.scrollWidth <= el.clientWidth),
      `totals fit at ${width}px`,
    ).toBeTruthy();
    expect(await smallTargets(sheet), `sheet targets at ${width}px`).toEqual([]);
    if (width === 375 || width === 1440) await axe(page, "[role=dialog]");
    await sheet.getByRole("list", { name: "Các lần thu tiền" }).getByRole("button").first().click();
    await expect(sheet).toHaveAccessibleName("Chi tiết khoản thu");
    await expect(sheet).toContainText("Chuyển khoản đợt một");
    expect(await smallTargets(sheet), `detail targets at ${width}px`).toEqual([]);
    if (width === 375) await axe(page, "[role=dialog]");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  }
  await page.setViewportSize({ width: 375, height: 900 });
  await axe(page, "main");
});
