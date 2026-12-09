import { test, expect } from "@playwright/test";
import {
  classIdOf,
  openPaymentHistory,
  openReceiptForm,
  openSection,
  submitReceipt,
  pickMonth, openStudentFees } from "./helpers";

test("teacher records partial receipts, retries a lost response once, and reloads debt history", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.evaluate(() => (window.location.hash = "#/classes"));
  await page.getByRole("button", { name: "Tạo lớp mới", exact: true }).click();
  const name = `Lớp công nợ ${Date.now()}`;
  await page.getByLabel("Tên lớp", { exact: true }).fill(name);
  await page.getByLabel("Môn học", { exact: true }).fill("Toán");
  await page.getByRole("button", { name: "Lưu lớp", exact: true }).click();
  await page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name, exact: true }) })
    .getByRole("link")
    .click();
  // A class opens on Lịch; the roster is the Học sinh tab.
  await page.locator("nav:visible").getByRole("link", { name: "Học sinh", exact: true }).first().click();
  await page
    .getByRole("button", { name: "Thêm học sinh mới", exact: true })
    .click();
  await page.getByLabel("Tên học sinh", { exact: true }).fill("An công nợ");
  await page.getByLabel("Ngày bắt đầu", { exact: true }).fill("2026-10-01");
  await page.getByRole("button", { name: "Lưu học sinh", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "An công nợ", exact: true }),
  ).toBeVisible();
  await openSection(page, "tuition");
  const payments = page.getByRole("region", { name: "Thanh toán và công nợ" });
  await expect(payments).toBeVisible();
  const classId = classIdOf(page);
  const enrollment = await (
    await page.request.get(`/api/classes/${classId}/enrollments`)
  ).json();
  const studentId = enrollment[0].studentId;
  async function write(path: string, data: unknown, method = "POST") {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.fetch(`/api${path}`, {
      method,
      headers: { "X-CSRF-TOKEN": csrf.token },
      data,
    });
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  for (const [month, amount, version] of [
    ["10", "500000", 0],
    ["11", "900000", 1],
  ] as const) {
    await write(`/billing/classes/${classId}/rates`, {
      effectiveFrom: `2026-${month}-01`,
      unitPriceVnd: amount,
      version,
    });
    const session = await write(`/classes/${classId}/sessions`, {
      date: `2026-${month}-02`,
      startTime: "18:00:00",
      endTime: "19:00:00",
      kind: "regular",
    });
    await write(
      `/classes/${classId}/sessions/${session.id}`,
      { status: "held", version: 1 },
      "PUT",
    );
    await write(
      `/classes/${classId}/sessions/${session.id}/attendance/${studentId}`,
      { status: "present", version: 0 },
      "PUT",
    );
  }
  await pickMonth(page, "Tháng học phí", "2026-11");
  await openStudentFees(page, "An công nợ");
  const student = payments.getByRole("article", { name: "Công nợ An công nợ" });
  await expect(
    student.getByText("Tổng cần thu: 1.400.000", { exact: false }),
  ).toBeVisible();
  const receipt = await openReceiptForm(student);
  await expect(
    receipt.getByRole("button", { name: "Ghi nhận tiền", exact: true }),
  ).toBeEnabled();
  await receipt.getByLabel("Số tiền nhận (đồng)").fill("700000");
  await receipt.getByLabel("Ngày nhận tiền").fill("2026-11-05");
  await receipt.getByLabel("Ghi chú nhận tiền").fill("Lần đầu");
  await page.route("**/api/billing/classes/*/payments", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            message: "Công nợ đã thay đổi. Vui lòng tải lại.",
          }),
        })
      : route.continue(),
  );
  await submitReceipt(receipt);
  await expect(receipt.getByRole("alert")).toContainText("đã thay đổi");
  await expect(receipt.getByLabel("Số tiền nhận (đồng)")).toHaveValue("700.000");
  await page.unroute("**/api/billing/classes/*/payments");
  await receipt.getByRole("button", { name: "Tải lại công nợ" }).click();
  await expect(
    receipt.getByRole("button", { name: "Ghi nhận tiền", exact: true }),
  ).toBeEnabled();
  // The server commits, but the browser loses the response. Retry must reuse the original request.
  await page.route("**/api/billing/classes/*/payments", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.abort("failed");
  });
  await submitReceipt(receipt);
  await expect(receipt.getByRole("alert")).toContainText("chưa rõ");
  await expect(receipt.getByLabel("Số tiền nhận (đồng)")).toHaveValue("700.000");
  await expect(receipt.getByLabel("Số tiền nhận (đồng)")).toBeDisabled();
  await page.unroute("**/api/billing/classes/*/payments");
  await receipt
    .getByRole("button", { name: "Thử lại khoản nhận tiền", exact: true })
    .click();
  // A saved receipt closes the dialog.
  await expect(receipt).toHaveCount(0);
  await expect(
    student.getByText("Tổng cần thu: 700.000", { exact: false }),
  ).toBeVisible();
  await expect(student).toContainText("Đã thu 1 lần");
  await expect(student).toContainText("Đã trả đủ");
  await expect(student).toContainText("Trả một phần");
  // The history sheet: totals, one row per receipt, and the receipt's details with how it was allocated.
  const history = await openPaymentHistory(student);
  await expect(
    history.getByRole("group", { name: "Tóm tắt học phí" }),
  ).toContainText("1 lần");
  const rows = history.getByRole("list", { name: "Các lần thu tiền" });
  await expect(rows.getByRole("listitem")).toHaveCount(1);
  await rows.getByRole("button").first().click();
  await expect(history).toContainText("Lần đầu");
  await expect(history).toContainText("Tiền mặt");
  await expect(history).toContainText("10/2026: 500.000");
  await expect(history).toContainText("11/2026: 200.000");
  await page.keyboard.press("Escape");
  await expect(history).toHaveCount(0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    student.getByText("Tổng cần thu: 700.000", { exact: false }),
  ).toBeVisible();
  const second = await openReceiptForm(student);
  await second.getByLabel("Số tiền nhận (đồng)").fill("800000");
  await second.getByLabel("Ghi chú nhận tiền").fill("Trả đủ và dư");
  await submitReceipt(second);
  await expect(
    student.getByText("Tổng cần thu: 0", { exact: false }),
  ).toBeVisible();
  await expect(
    student.getByText("Tiền chưa phân bổ: 100.000", { exact: false }),
  ).toBeVisible();
  await expect(student).toContainText("Đã thu 2 lần");
  const third = await openReceiptForm(student);
  await third.getByLabel("Số tiền nhận (đồng)").fill("10000");
  await page.route("**/api/billing/classes/*/payments", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ message: "Quyền sử dụng đã hết hạn." }),
        })
      : route.continue(),
  );
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        email: process.env.DEMO_EMAIL,
        access: {
          canRead: true,
          canWrite: false,
          canUseAi: false,
          status: "expired",
        },
      }),
    }),
  );
  await submitReceipt(third);
  await expect(third.getByRole("alert")).toContainText("hết hạn");
  await expect(third.getByLabel("Số tiền nhận (đồng)")).toHaveValue("10.000");
  await expect(
    third.getByRole("button", { name: "Ghi nhận tiền", exact: true }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
